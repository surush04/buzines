import { CanActivate, ExecutionContext, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { BillingService } from '../../modules/billing/billing.service';
import { PrismaService } from '../../prisma/prisma.service';
import { IS_PUBLIC_KEY, MANAGEMENT_KEY } from '../decorators/auth.decorators';

interface Req {
  method?: string;
  params?: Record<string, string>;
  user?: { sub: string; role: UserRole };
}

/** Keeps companies apart: a route that names a company is open only to its owner and members. */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private prisma: PrismaService,
    private reflector: Reflector,
    private billing: BillingService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    const req = context.switchToHttp().getRequest<Req>();
    if (req.method === 'OPTIONS' || !req.user) return true;

    const companyId = await this.companyOf(context.getClass().name, req.params ?? {});
    if (!companyId) return true;
    await this.assertMember(companyId, req.user);

    if (this.reflector.getAllAndOverride<boolean>(MANAGEMENT_KEY, targets) && !(await this.billing.isManaged(companyId))) {
      throw new HttpException({ statusCode: 402, message: 'PLAN_REQUIRED' }, 402);
    }
    return true;
  }

  private async companyOf(controller: string, p: Record<string, string>): Promise<string | null> {
    if (p.companyId) return p.companyId;
    if (controller === 'AiController') {
      if (p.projectId) {
        return this.found(await this.prisma.project.findUnique({ where: { id: p.projectId }, select: { companyId: true } }));
      }
      if (p.employeeId) {
        return this.found(await this.prisma.employee.findUnique({ where: { id: p.employeeId }, select: { companyId: true } }));
      }
    }
    if (controller === 'DirectiveController' && p.id) {
      return this.found(await this.prisma.adminDirective.findUnique({ where: { id: p.id }, select: { companyId: true } }));
    }
    return null;
  }

  private found(row: { companyId: string } | null) {
    if (!row) throw new NotFoundException();
    return row.companyId;
  }

  private async assertMember(companyId: string, user: { sub: string; role: UserRole }) {
    if (user.role === UserRole.SUPER_ADMIN) return;
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, OR: [{ ownerId: user.sub }, { employees: { some: { userId: user.sub } } }] },
      select: { id: true },
    });
    if (!company) throw new ForbiddenException('Not a member of this company');
  }
}
