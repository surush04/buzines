import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { LlmService } from '../../infrastructure/ai/llm.service';
import { displayStatus, isOverdue, weightedProgress } from '../../common/project-progress';
import { Period, financeWarnings, hourIn } from './overview';
import { OverviewService } from './overview.service';
import { RecProject, buildRecommendations } from './recommendations';

/** Everything the owner's home page shows, gathered from the modules that own the data. */
@Injectable()
export class HomeService {
  constructor(
    private prisma: PrismaService,
    private overview: OverviewService,
    private llm: LlmService,
  ) {}

  async home(companyId: string, userId: string, period: Period, browserZone?: string) {
    const now = new Date();
    const [company, data, rows, projects, pins, kpis, probe] = await Promise.all([
      this.prisma.company.findUniqueOrThrow({
        where: { id: companyId },
        select: { timezone: true, aiSettings: { select: { aiPaused: true } } },
      }),
      this.overview.overview(companyId, period),
      this.prisma.financePeriod.findMany({ where: { companyId } }),
      this.prisma.project.findMany({
        where: { companyId },
        include: {
          owner: { select: { firstName: true, lastName: true } },
          tasks: {
            where: { parentTaskId: null },
            include: {
              assignments: { include: { employee: { select: { firstName: true, lastName: true } } } },
              completionReports: { select: { status: true } },
              responses: { orderBy: { createdAt: 'desc' }, take: 1, select: { message: true } },
            },
            orderBy: { sortOrder: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.pinnedProject.findMany({ where: { userId, project: { companyId } }, select: { projectId: true } }),
      this.prisma.employeeKpi.findMany({ where: { companyId }, include: { employee: { select: { firstName: true } } } }),
      this.llm.probe(),
    ]);

    // "UTC" is the default nobody chose; the owner's own clock is closer to the truth.
    const timezone = company.timezone !== 'UTC' ? company.timezone : (browserZone ?? 'UTC');
    const pinned = new Set(pins.map((p) => p.projectId));
    const fullName = (e?: { firstName: string; lastName: string } | null) => (e ? `${e.firstName} ${e.lastName}` : null);

    const cards = projects.map((p) => {
      const tasks = p.tasks.filter((t) => t.status !== 'CANCELLED');
      const reports = tasks.flatMap((t) => t.completionReports);
      const count = (...s: string[]) => tasks.filter((t) => s.includes(t.status)).length;
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        goal: p.goal,
        kpi: p.kpi,
        status: displayStatus(p, now),
        storedStatus: p.status,
        progress: weightedProgress(p.tasks),
        priority: p.priority,
        startDate: p.startDate,
        deadline: p.deadline,
        budget: p.budget,
        owner: fullName(p.owner),
        pinned: pinned.has(p.id),
        showOnPage: p.showOnPage,
        sourceMessageId: p.sourceMessageId,
        updatedAt: p.updatedAt,
        stats: {
          total: tasks.length,
          done: count('COMPLETED'),
          inProgress: count('IN_PROGRESS', 'ACCEPTED'),
          overdue: tasks.filter((t) => isOverdue(t, now)).length,
          blocked: count('BLOCKED'),
          verified: reports.filter((r) => r.status === 'VERIFIED').length,
          reports: reports.length,
          reported: tasks.filter((t) => t.completionReports.length).length,
        },
        tasks: tasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: isOverdue(t, now) ? 'OVERDUE' : t.status,
          weight: t.weight,
          deadline: t.deadline,
          assignee: t.assignments[0]?.employee.firstName ?? null,
        })),
      };
    });

    const recProjects: RecProject[] = projects.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      deadline: p.deadline,
      owner: fullName(p.owner),
      tasks: p.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        weight: t.weight,
        deadline: t.deadline,
        assignee: fullName(t.assignments[0]?.employee),
        lastReport: t.responses[0]?.message?.slice(0, 160) ?? null,
      })),
    }));

    const open = cards.filter((c) => ['new', 'planned', 'work', 'attention'].includes(c.status));
    return {
      generatedAt: now,
      timezone,
      greeting: {
        hour: hourIn(timezone, now),
        active: open.length,
        attention: open.filter((c) => c.status === 'attention').length,
        revenueChange: data.finance?.change?.revenue ?? null,
        expensesChange: data.finance?.change?.expenses ?? null,
        hasFinance: !!data.finance,
      },
      ai: {
        state: company.aiSettings?.aiPaused ? 'paused' : probe.state,
        provider: probe.provider,
      },
      finance: data.finance && {
        ...data.finance,
        updatedAt: new Date(Math.max(...rows.map((r) => +r.updatedAt))),
        warnings: financeWarnings(rows, data.finance, now),
      },
      projects: cards,
      recommendations: buildRecommendations(
        {
          projects: recProjects,
          finance: data.finance,
          kpis: kpis.map((k) => ({ name: k.name, employee: k.employee.firstName, planValue: k.planValue, factValue: k.factValue })),
        },
        now,
      ),
      alerts: data.alerts,
    };
  }
}
