import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { AiAutonomyLevel, CalendarEventType, Prisma, ProjectStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BillingService } from '../billing/billing.service';
import { DiagnosticsService } from './diagnostics.service';
import { Finding, Proposal, proposalProblem, sanitizeProposal } from './proposal';

const RESPONSIBLE: Record<string, string> = { ru: 'Ответственная должность', tg: 'Вазифаи масъул', en: 'Responsible position' };
const STAGES: Record<string, string> = { ru: 'Этапы', tg: 'Марҳилаҳо', en: 'Stages' };
const RESOURCES: Record<string, string> = { ru: 'Ресурсы', tg: 'Захираҳо', en: 'Resources' };

const inMonths = (n: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() + n);
  return d;
};

/** Turns an approved proposal into the company workspace. */
@Injectable()
export class ProvisionService {
  constructor(
    private prisma: PrismaService,
    private billing: BillingService,
    private diagnostics: DiagnosticsService,
  ) {}

  async edit(userId: string, id: string, raw: unknown) {
    const s = await this.diagnostics.own(userId, id);
    const proposal = sanitizeProposal(raw, null, null);
    const done = await this.prisma.diagnosticSession.updateMany({
      where: { id: s.id, status: 'PROPOSED' },
      data: { proposal: proposal as unknown as Prisma.InputJsonValue },
    });
    if (!done.count) throw new ConflictException('NOT_EDITABLE');
    await this.prisma.auditEvent.create({ data: { actorUserId: userId, action: 'PROPOSAL_EDIT', targetType: 'DiagnosticSession', targetId: s.id } });
    return this.diagnostics.view(userId, id);
  }

  async approve(userId: string, id: string): Promise<{ companyId: string }> {
    const s = await this.diagnostics.own(userId, id);
    // A repeated click returns the company that is already there.
    if (s.status === 'PROVISIONED' && s.companyId) return { companyId: s.companyId };
    if (s.status !== 'PROPOSED' || !s.proposal) throw new ConflictException('NOT_READY');
    const proposal = sanitizeProposal(s.proposal, null, null);
    const problem = proposalProblem(proposal);
    if (problem) throw new BadRequestException(problem);

    const reusable = await this.prisma.company.findFirst({ where: { ownerId: userId, onboardingDone: false }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (!reusable) await this.billing.assertCompanyLimit(userId);

    const companyId = await this.prisma.$transaction(
      async (tx) => {
        // The row lock makes a second approval wait and then find nothing to do.
        const claimed = await tx.diagnosticSession.updateMany({ where: { id: s.id, status: 'PROPOSED' }, data: { status: 'PROVISIONING', approvedAt: new Date() } });
        if (!claimed.count) throw new ConflictException('ALREADY_APPROVED');
        const company = await this.build(tx, userId, s, proposal, reusable?.id);
        await tx.diagnosticSession.update({ where: { id: s.id }, data: { status: 'PROVISIONED', companyId: company } });
        await tx.assistantConversation.updateMany({
          where: { userId, id: { in: [s.conversationId, s.sourceConversationId].filter((x): x is string => !!x) } },
          data: { companyId: company },
        });
        await tx.userNotification.create({ data: { userId, kind: 'COMPANY_READY', link: '/commands' } });
        await tx.auditEvent.create({ data: { companyId: company, actorUserId: userId, action: 'PROPOSAL_APPROVE', targetType: 'DiagnosticSession', targetId: s.id } });
        return company;
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    return { companyId };
  }

  private async build(
    tx: Prisma.TransactionClient,
    userId: string,
    s: Awaited<ReturnType<DiagnosticsService['own']>>,
    p: Proposal,
    reuseId?: string,
  ): Promise<string> {
    const lang = s.language;
    const employees = s.answers.find((a) => a.key === 'scale.employees' && a.status === 'ANSWERED')?.value;
    const data = {
      name: p.profile.name,
      industry: p.profile.industry || null,
      description: p.profile.description || null,
      teamSize: typeof employees === 'number' ? Math.round(employees) : null,
      onboardingDone: true,
    };
    const company = reuseId
      ? await tx.company.update({ where: { id: reuseId }, data })
      : await tx.company.create({ data: { ...data, ownerId: userId } });
    const companyId = company.id;
    await tx.companySettings.upsert({ where: { companyId }, update: { language: lang }, create: { companyId, language: lang } });
    // The AI starts as an adviser: it may propose, not act.
    await tx.aiSettings.upsert({ where: { companyId }, update: { autonomyLevel: AiAutonomyLevel.ADVISOR }, create: { companyId, autonomyLevel: AiAutonomyLevel.ADVISOR } });

    const stages = s.stages.map((x) => x.result as unknown as { findings?: Finding[] } | null);
    const profile = {
      products: p.profile.products || null,
      geography: p.profile.geography || null,
      audience: p.profile.audience || null,
      directions: p.profile.directions || null,
      branches: s.answers.filter((a) => a.key.startsWith('scale.branch') && a.text).map((a) => a.text).join('\n') || null,
      findings: stages.flatMap((x) => x?.findings ?? []) as unknown as Prisma.InputJsonValue,
      missing: p.missing,
    };
    await tx.businessProfile.upsert({ where: { companyId }, update: profile, create: { companyId, ...profile } });

    const departments = new Map<string, string>();
    for (const d of p.departments) {
      const row = await tx.department.upsert({
        where: { companyId_name: { companyId, name: d.name } },
        update: {},
        create: { companyId, name: d.name, description: d.description || null },
      });
      departments.set(d.id, row.id);
    }

    const positions = new Map<string, string>();
    for (const x of p.positions) {
      const row = await tx.position.create({
        data: { companyId, title: x.title, departmentId: x.departmentId ? departments.get(x.departmentId) : null, isHead: x.isHead, responsibilities: x.responsibilities || null },
      });
      positions.set(x.id, row.id);
    }
    for (const x of p.positions) {
      if (x.reportsToId) await tx.position.update({ where: { id: positions.get(x.id)! }, data: { reportsToId: positions.get(x.reportsToId) } });
    }
    const titleOf = (id: string | null) => p.positions.find((x) => x.id === id)?.title;
    const note = (id: string | null) => (titleOf(id) ? `${RESPONSIBLE[lang]}: ${titleOf(id)}` : null);

    const now = new Date();
    await tx.strategy.updateMany({ where: { companyId }, data: { isMain: false } });
    const strategy = await tx.strategy.create({
      data: {
        companyId,
        title: p.strategy.title,
        direction: p.strategy.direction || null,
        desiredResult: p.strategy.desiredResult || null,
        startDate: now,
        endDate: inMonths(p.strategy.months),
        isMain: true,
      },
    });

    const goals = new Map<string, string>();
    for (const g of p.goals) {
      const row = await tx.companyGoal.create({
        data: { companyId, strategyId: strategy.id, title: g.title, description: g.description || null, expectedResult: g.expectedResult || null, priority: g.priority, deadline: inMonths(g.months) },
      });
      goals.set(g.id, row.id);
    }

    const plans = new Map<string, string>();
    for (const [i, x] of p.plans.entries()) {
      const text = [
        x.stages.length ? `${STAGES[lang]}:\n${x.stages.map((v, n) => `${n + 1}. ${v}`).join('\n')}` : null,
        x.resources ? `${RESOURCES[lang]}: ${x.resources}` : null,
        note(x.responsibleId),
      ];
      const row = await tx.strategyPlan.create({
        data: { companyId, title: x.title, description: text.filter(Boolean).join('\n\n') || null, startDate: now, endDate: inMonths(x.months), sortOrder: i, goals: { connect: { id: goals.get(x.goalId)! } } },
      });
      plans.set(x.id, row.id);
    }

    const projects = new Map<string, string>();
    for (const [i, x] of p.projects.entries()) {
      const row = await tx.project.create({
        data: { companyId, name: x.title, description: x.description || null, expectedResult: x.expectedResult || null, startDate: now, deadline: inMonths(x.months), status: ProjectStatus.PLANNING, planId: plans.get(x.planId), planOrder: i },
      });
      await tx.calendarEvent.create({ data: { companyId, title: row.name, type: CalendarEventType.DEADLINE, startAt: row.deadline, projectId: row.id } });
      projects.set(x.id, row.id);
    }

    // Tasks stay unassigned: the owner decides who gets them.
    for (const t of p.tasks) {
      await tx.task.create({
        data: { projectId: projects.get(t.projectId)!, title: t.title, description: note(t.responsibleId), status: TaskStatus.PENDING, deadline: new Date(+now + t.days * 24 * 3600_000) },
      });
    }

    for (const k of p.kpis) {
      await tx.kpi.create({
        data: {
          companyId,
          scope: k.scope,
          departmentId: k.scope === 'DEPARTMENT' ? departments.get(k.refId!) : null,
          positionId: k.scope === 'POSITION' ? positions.get(k.refId!) : null,
          goalId: k.goalId ? goals.get(k.goalId) : null,
          name: k.name,
          unit: k.unit || null,
          target: k.target,
        },
      });
    }

    for (const text of p.recommendations) {
      await tx.aiRecommendation.create({ data: { companyId, type: 'DIAGNOSTIC', title: text.slice(0, 120), description: text } });
    }
    return companyId;
  }

  /** Organization and KPI of a company for the panel. */
  async organization(companyId: string) {
    const [profile, departments, positions, kpis] = await Promise.all([
      this.prisma.businessProfile.findUnique({ where: { companyId } }),
      this.prisma.department.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, description: true } }),
      this.prisma.position.findMany({
        where: { companyId },
        orderBy: { createdAt: 'asc' },
        include: { employee: { select: { id: true, firstName: true, lastName: true } } },
      }),
      this.prisma.kpi.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' } }),
    ]);
    return { profile, departments, positions, kpis, managed: await this.billing.isManaged(companyId) };
  }

  async updatePosition(companyId: string, userId: string, id: string, data: { title?: string; responsibilities?: string; employeeId?: string | null }) {
    if (data.employeeId && !(await this.prisma.employee.count({ where: { id: data.employeeId, companyId } }))) throw new BadRequestException('Unknown employee');
    const done = await this.prisma.position.updateMany({ where: { id, companyId }, data });
    if (!done.count) throw new BadRequestException('Unknown position');
    await this.prisma.auditEvent.create({ data: { companyId, actorUserId: userId, action: 'POSITION_UPDATE', targetType: 'Position', targetId: id } });
    return this.organization(companyId);
  }

  async removePosition(companyId: string, userId: string, id: string) {
    await this.prisma.position.deleteMany({ where: { id, companyId } });
    await this.prisma.auditEvent.create({ data: { companyId, actorUserId: userId, action: 'POSITION_DELETE', targetType: 'Position', targetId: id } });
    return this.organization(companyId);
  }
}
