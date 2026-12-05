import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentStatus, PlanCode, Prisma } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { PERIOD_DAYS, PLANS, PlanLimits, effectivePlan, nextPeriodEnd } from './plans';

const PAID_PLANS: PlanCode[] = [PlanCode.START, PlanCode.BUSINESS];

export interface WebhookEvent {
  orderId: string;
  paymentId: string;
  status: string;
  amount: string | number;
  currency: string;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  // ─── Plans and limits ──────────────────────────────────────────────────────

  private price(plan: PlanCode): Prisma.Decimal | null {
    if (plan === PlanCode.FREE) return new Prisma.Decimal(0);
    const raw = this.config.get<string>(plan === PlanCode.START ? 'billing.priceStart' : 'billing.priceBusiness');
    if (!raw || !/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) return null;
    return new Prisma.Decimal(raw);
  }

  private get currency() {
    return this.config.get<string>('billing.currency') ?? 'TJS';
  }

  private get paymentsReady() {
    return !!this.config.get<string>('billing.checkoutUrl') && !!this.config.get<string>('billing.webhookSecret');
  }

  async plans(userId: string) {
    const current = await this.planOf(userId);
    const sub = await this.prisma.subscription.findUnique({ where: { userId } });
    return {
      current,
      periodEnd: current === PlanCode.FREE || !this.billingEnabled ? null : (sub?.periodEnd ?? null),
      paymentsReady: this.paymentsReady,
      currency: this.currency,
      periodDays: PERIOD_DAYS,
      plans: [PlanCode.FREE, ...PAID_PLANS].map((code) => ({ code, price: this.price(code)?.toNumber() ?? null, ...PLANS[code] })),
    };
  }

  /** With BILLING_ENABLED off (the default) everyone has full access and no plan is asked for. */
  get billingEnabled(): boolean {
    return this.config.get<boolean>('billing.enabled') ?? false;
  }

  async planOf(userId: string): Promise<PlanCode> {
    if (!this.billingEnabled) return PlanCode.LEGACY;
    return effectivePlan(await this.prisma.subscription.findUnique({ where: { userId } }));
  }

  async limitsOf(userId: string): Promise<PlanLimits> {
    return PLANS[await this.planOf(userId)];
  }

  /** May the AI and the owner take real actions in this company? */
  async isManaged(companyId: string): Promise<boolean> {
    return !!(await this.prisma.company.findFirst({ where: { id: companyId, ...this.managedCompanies() }, select: { id: true } }));
  }

  managedCompanies(): Prisma.CompanyWhereInput {
    if (!this.billingEnabled) return {};
    const managed = (Object.keys(PLANS) as PlanCode[]).filter((p) => PLANS[p].management);
    return {
      owner: {
        OR: [
          { role: 'SUPER_ADMIN' },
          { subscription: { plan: { in: managed }, OR: [{ periodEnd: null }, { periodEnd: { gt: new Date() } }] } },
        ],
      },
    };
  }

  async assertCompanyLimit(userId: string) {
    const { companies } = await this.limitsOf(userId);
    if (companies !== null && (await this.prisma.company.count({ where: { ownerId: userId } })) >= companies) {
      throw new HttpException({ statusCode: 402, message: 'COMPANY_LIMIT' }, 402);
    }
  }

  async assertEmployeeLimit(companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { ownerId: true } });
    if (!company) throw new NotFoundException('Company not found');
    const { employees } = await this.limitsOf(company.ownerId);
    if (employees !== null && (await this.prisma.employee.count({ where: { companyId } })) >= employees) {
      throw new HttpException({ statusCode: 402, message: 'EMPLOYEE_LIMIT' }, 402);
    }
  }

  async assertAiLimit(userId: string) {
    const { aiMessagesPerDay } = await this.limitsOf(userId);
    if (aiMessagesPerDay === null) return;
    const since = new Date(Date.now() - 24 * 3600_000);
    const used = await this.prisma.assistantMessage.count({ where: { fromUser: true, createdAt: { gte: since }, conversation: { userId } } });
    if (used >= aiMessagesPerDay) throw new HttpException({ statusCode: 429, message: 'AI_LIMIT' }, 429);
  }

  // ─── Payments ──────────────────────────────────────────────────────────────

  async createOrder(userId: string, plan: PlanCode) {
    if (!PAID_PLANS.includes(plan)) throw new BadRequestException('Unknown plan');
    const amount = this.price(plan);
    if (!amount) throw new ConflictException('PRICE_NOT_SET');
    if (!this.paymentsReady) throw new ConflictException('PAYMENTS_NOT_CONFIGURED');
    const payment = await this.prisma.payment.create({ data: { userId, plan, amount, currency: this.currency } });
    const returnUrl = `${this.config.get<string>('frontendUrl')?.split(',')[0]}/plans?order=${payment.id}`;
    const fill: Record<string, string> = { orderId: payment.id, amount: amount.toFixed(2), currency: payment.currency, returnUrl };
    const checkoutUrl = this.config.get<string>('billing.checkoutUrl')!.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(fill[k] ?? ''));
    return { orderId: payment.id, checkoutUrl };
  }

  async order(userId: string, id: string) {
    const payment = await this.prisma.payment.findFirst({ where: { id, userId }, select: { id: true, plan: true, status: true, amount: true, currency: true } });
    if (!payment) throw new NotFoundException('Order not found');
    return { ...payment, amount: payment.amount.toNumber() };
  }

  /** The only place that activates a paid plan. */
  async confirm(rawBody: Buffer | undefined, signature: string | undefined) {
    const secret = this.config.get<string>('billing.webhookSecret');
    if (!secret) throw new ServiceUnavailableException('Payments are not configured');
    const expected = createHmac('sha256', secret).update(rawBody ?? '').digest();
    const given = Buffer.from(/^[0-9a-f]{64}$/i.test(signature ?? '') ? signature! : '', 'hex');
    if (!rawBody || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new ForbiddenException('Bad signature');
    }
    let event: WebhookEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8')) as WebhookEvent;
    } catch {
      throw new BadRequestException('Bad payload');
    }
    if (typeof event?.orderId !== 'string' || typeof event.paymentId !== 'string') throw new BadRequestException('Bad payload');

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: event.orderId } });
      if (!payment) throw new NotFoundException('Order not found');
      if (payment.status === PaymentStatus.PAID) return { ok: true, status: payment.status };

      const paid = event.status === 'paid';
      if (paid) {
        const amount = Number(event.amount);
        if (!Number.isFinite(amount) || !payment.amount.equals(new Prisma.Decimal(amount)) || event.currency !== payment.currency) {
          this.logger.error(`Payment ${payment.id}: confirmed sum does not match the order`);
          throw new ConflictException('Sum mismatch');
        }
      }
      // A repeated confirmation finds nothing to update.
      const claimed = await tx.payment.updateMany({
        where: { id: payment.id, status: { not: PaymentStatus.PAID } },
        data: paid
          ? { status: PaymentStatus.PAID, providerRef: event.paymentId, paidAt: new Date() }
          : { status: PaymentStatus.FAILED },
      });
      if (!paid || !claimed.count) return { ok: true, status: paid ? PaymentStatus.PAID : PaymentStatus.FAILED };

      const sub = await tx.subscription.findUnique({ where: { userId: payment.userId } });
      const data = { plan: payment.plan, periodEnd: nextPeriodEnd(sub, payment.plan) };
      await tx.subscription.upsert({ where: { userId: payment.userId }, update: data, create: { userId: payment.userId, ...data } });
      await tx.userNotification.create({ data: { userId: payment.userId, kind: 'PLAN_ACTIVATED', link: '/plans' } });
      await tx.auditEvent.create({
        data: { actorUserId: payment.userId, action: 'PLAN_ACTIVATED', targetType: 'Subscription', targetId: payment.id, metadata: { plan: payment.plan } },
      });
      return { ok: true, status: PaymentStatus.PAID };
    });
  }
}
