import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  CalendarEventType,
  CompanyGoal,
  GoalMetric,
  NotificationChannel,
  NotificationType,
  Prisma,
  ProjectStatus,
  StrategyStatus,
  TaskStatus,
} from '@prisma/client';
import { displayStatus, isOverdue, refreshProject, weightedProgress } from '../../common/project-progress';
import { AppLang, BusinessContextService } from '../../infrastructure/ai/business-context.service';
import { LlmService } from '../../infrastructure/ai/llm.service';
import { NotificationService } from '../../infrastructure/notifications/notification.service';
import { PrismaService } from '../../prisma/prisma.service';
import { goalTitle, parseDeadline, measure as parseMeasure } from '../assistant/intent-parser';
import { planTopic } from '../assistant/plan-templates';
import { OpsService } from '../bos/ops.service';
import { FinanceRow, Period, financeOverview, financeWarnings, profitOf } from '../dashboard/overview';
import {
  AnalysisInput,
  Finding,
  GoalMeasure,
  Impact,
  PRIORITY_WEIGHT,
  analyse,
  kpiAttainment,
  makesCycle,
  measureGoal,
  projectImpact,
  rescale,
  strategyImpact,
  weightedMean,
} from './strategy-calc';
import {
  FinancePlansDto,
  GoalDto,
  NewTasksDto,
  PlanDto,
  RoadmapProjectDto,
  StrategyDto,
  UpdateGoalDto,
  UpdatePlanDto,
  UpdateStrategyDto,
} from './strategy.dto';
import { adviceText, answerText, problemText, sourceText } from './strategy.texts';

const DAY_MS = 24 * 3600_000;
const CLOSED_PROJECT: ProjectStatus[] = [ProjectStatus.COMPLETED, ProjectStatus.CANCELLED, ProjectStatus.ARCHIVED];
const CLOSED_TASK: TaskStatus[] = [TaskStatus.COMPLETED, TaskStatus.CANCELLED];
/** More open tasks than this at once counts as overload. */
const OVERLOAD = 10;

const fullName = (e?: { firstName: string; lastName: string } | null) => (e ? `${e.firstName} ${e.lastName}` : null);
const round = (x: number | null) => (x === null ? null : Math.round(x));

type Loaded = Awaited<ReturnType<StrategyService['load']>>;

@Injectable()
export class StrategyService {
  private readonly logger = new Logger(StrategyService.name);

  constructor(
    private prisma: PrismaService,
    private ops: OpsService,
    private llm: LlmService,
    private context: BusinessContextService,
    private notifications: NotificationService,
  ) {}

  // ─── Reading ───────────────────────────────────────────────────────────────

  async page(companyId: string, opts: { year?: number; strategyId?: string; period?: Period; tz?: string; lang?: AppLang }) {
    const now = new Date();
    const [d, probe] = await Promise.all([this.load(companyId), this.llm.probe()]);
    const lang = opts.lang ?? d.lang;
    const tz = d.company.timezone !== 'UTC' ? d.company.timezone : (opts.tz ?? 'UTC');
    const today = localDay(now, tz);
    const year = opts.year ?? Number(today.slice(0, 4));
    const inYear = (from: Date, to: Date) => from.getFullYear() <= year && to.getFullYear() >= year;

    const years = new Set<number>([Number(today.slice(0, 4)), year]);
    for (const s of d.strategies) for (let y = s.startDate.getFullYear(); y <= Math.min(s.endDate.getFullYear(), s.startDate.getFullYear() + 20); y++) years.add(y);

    const visible = d.strategies.filter((s) => s.status !== StrategyStatus.ARCHIVED && inYear(s.startDate, s.endDate));
    const main = visible.find((s) => s.isMain) ?? visible[0] ?? null;
    const selected = visible.find((s) => s.id === opts.strategyId) ?? main;

    const strategies = visible.map((s) => {
      const goals = d.goals.filter((g) => g.strategyId === s.id && g.status !== 'CANCELLED');
      return {
        ...s,
        owner: fullName(s.owner),
        progress: this.strategyProgress(d, s.id, year),
        goalCount: goals.length,
        planCount: this.plansOf(d, s.id).length,
      };
    });

    const tree = selected ? this.tree(d, selected.id, year, now) : { goals: [], plans: [] };
    const plans = tree.plans.filter((p) => inYear(p.startDate, p.endDate)).map((p) => ({ ...p, projects: p.projects.filter((x) => inYear(x.startDate, x.deadline)) }));
    const projects = plans.flatMap((p) => p.projects);
    const tasks = projects.flatMap((p) => p.tasks.filter((t) => t.status !== TaskStatus.CANCELLED));
    const findings = selected ? this.findings(d, selected.id, year, now) : [];

    return {
      generatedAt: now,
      today,
      timezone: tz,
      year,
      years: [...years].sort(),
      ai: { state: d.company.aiSettings?.aiPaused ? 'paused' : probe.state },
      main: main && { id: main.id, title: main.title, progress: strategies.find((s) => s.id === main.id)!.progress },
      strategies,
      archived: d.strategies.filter((s) => s.status === StrategyStatus.ARCHIVED).map((s) => ({ id: s.id, title: s.title })),
      selectedId: selected?.id ?? null,
      counts: {
        strategies: visible.filter((s) => s.status === StrategyStatus.ACTIVE).length,
        goals: tree.goals.length,
        plans: plans.length,
        projects: projects.length,
        tasks: tasks.length,
        overdue: tasks.filter((t) => t.overdue).length,
        kpi: kpiAttainment(tree.goals.flatMap((g) => g.kpis)),
      },
      goals: tree.goals,
      plans,
      freeProjects: d.projects.filter((p) => !p.planId && !CLOSED_PROJECT.includes(p.status)).map((p) => ({ id: p.id, name: p.name })),
      unlinkedGoals: d.goals.filter((g) => !g.strategyId && g.status !== 'CANCELLED').map((g) => ({ id: g.id, title: g.title })),
      employees: d.employees.map((e) => ({ id: e.id, name: fullName(e)!, open: e.open })),
      kpis: d.kpis.map((k) => ({ id: k.id, name: k.name, employee: k.employee.firstName, plan: k.planValue, fact: k.factValue, unit: k.unit, goalId: k.goalId })),
      kpi: this.kpiBlock(d, year, opts.period ?? 'year', now),
      findings: findings.map((f) => this.describe(lang, f)),
    };
  }

  async history(companyId: string, type: string, id: string) {
    const rows = await this.prisma.auditEvent.findMany({
      where: { companyId, targetType: type, targetId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { actor: { select: { firstName: true, lastName: true } } },
    });
    return rows.map((r) => ({ id: r.id, action: r.action, at: r.createdAt, by: fullName(r.actor), changes: (r.metadata as { changes?: unknown } | null)?.changes ?? null }));
  }

  private async load(companyId: string) {
    const [company, settings, strategies, goals, plans, projects, kpis, finance, financePlans, employees] = await Promise.all([
      this.prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { timezone: true, aiSettings: { select: { aiPaused: true } } } }),
      this.prisma.companySettings.findUnique({ where: { companyId }, select: { marginMethod: true, language: true } }),
      this.prisma.strategy.findMany({ where: { companyId }, include: { owner: { select: { firstName: true, lastName: true } } }, orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }] }),
      this.prisma.companyGoal.findMany({ where: { companyId }, include: { owner: { select: { firstName: true, lastName: true } }, plans: { select: { id: true } } }, orderBy: { createdAt: 'asc' } }),
      this.prisma.strategyPlan.findMany({ where: { companyId }, include: { owner: { select: { firstName: true, lastName: true } }, goals: { select: { id: true } } }, orderBy: [{ sortOrder: 'asc' }, { startDate: 'asc' }] }),
      this.prisma.project.findMany({
        where: { companyId },
        include: {
          owner: { select: { firstName: true, lastName: true } },
          tasks: { where: { parentTaskId: null }, include: { assignments: { include: { employee: { select: { firstName: true, lastName: true } } } } }, orderBy: { sortOrder: 'asc' } },
        },
        orderBy: [{ planOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.employeeKpi.findMany({ where: { companyId }, include: { employee: { select: { firstName: true } } } }),
      this.prisma.financePeriod.findMany({ where: { companyId }, orderBy: { month: 'asc' } }),
      this.prisma.financePlan.findMany({ where: { companyId }, orderBy: { month: 'asc' } }),
      this.prisma.employee.findMany({
        where: { companyId, status: 'ACTIVE' },
        select: { id: true, firstName: true, lastName: true, taskAssignments: { where: { task: { status: { notIn: CLOSED_TASK } } }, select: { id: true } } },
      }),
    ]);
    const lang: AppLang = settings?.language === 'en' || settings?.language === 'tg' ? settings.language : 'ru';
    return {
      company,
      lang,
      method: settings?.marginMethod ?? ('OPERATING' as const),
      strategies,
      goals,
      plans,
      projects,
      kpis,
      finance,
      financePlans,
      employees: employees.map(({ taskAssignments, ...e }) => ({ ...e, open: taskAssignments.length })),
    };
  }

  /** Latest monthly value of a finance metric, in the currency of the latest month. */
  private actual(d: Loaded, metric: GoalMetric, year: number): number | null {
    if (metric === GoalMetric.MANUAL) return null;
    const row = d.finance.filter((r) => r.month <= `${year}-12`).at(-1);
    if (!row) return null;
    if (metric === GoalMetric.REVENUE) return row.revenue;
    return metric === GoalMetric.EXPENSES ? row.expenses : profitOf([row], d.method);
  }

  private plansOf(d: Loaded, strategyId: string) {
    const goalIds = new Set(d.goals.filter((g) => g.strategyId === strategyId && g.status !== 'CANCELLED').map((g) => g.id));
    return d.plans.filter((p) => p.status !== 'CANCELLED' && p.goals.some((g) => goalIds.has(g.id)));
  }

  private planProgress(d: Loaded, planId: string): number | null {
    const projects = d.projects.filter((p) => p.planId === planId && p.status !== ProjectStatus.CANCELLED && p.status !== ProjectStatus.ARCHIVED);
    return round(weightedMean(projects.map((p) => ({ value: weightedProgress(p.tasks), weight: PRIORITY_WEIGHT[p.priority] }))));
  }

  private goalMeasure(d: Loaded, g: Loaded['goals'][number], year: number): GoalMeasure {
    const plans = d.plans.filter((p) => p.status !== 'CANCELLED' && g.plans.some((x) => x.id === p.id));
    const fromProjects = weightedMean(plans.map((p) => ({ value: this.planProgress(d, p.id), weight: PRIORITY_WEIGHT[p.priority] })));
    return measureGoal(g, this.actual(d, g.metric, year), fromProjects);
  }

  private strategyProgress(d: Loaded, strategyId: string, year: number): number | null {
    const goals = d.goals.filter((g) => g.strategyId === strategyId && g.status !== 'CANCELLED');
    return round(weightedMean(goals.map((g) => ({ value: g.status === 'DONE' ? 100 : this.goalMeasure(d, g, year).progress, weight: g.weight }))));
  }

  private tree(d: Loaded, strategyId: string, year: number, now: Date) {
    const goals = d.goals
      .filter((g) => g.strategyId === strategyId && g.status !== 'CANCELLED')
      .map((g) => ({
        ...g,
        owner: fullName(g.owner),
        planIds: g.plans.map((p) => p.id),
        measure: g.status === 'DONE' ? { ...this.goalMeasure(d, g, year), progress: 100 } : this.goalMeasure(d, g, year),
        kpis: d.kpis.filter((k) => k.goalId === g.id).map((k) => ({ id: k.id, name: k.name, employee: k.employee.firstName, plan: k.planValue, fact: k.factValue, unit: k.unit })),
      }));
    const plans = this.plansOf(d, strategyId).map((p) => ({
      ...p,
      owner: fullName(p.owner),
      goalIds: p.goals.map((g) => g.id),
      progress: this.planProgress(d, p.id),
      late: p.status === 'ACTIVE' && p.endDate < now && (this.planProgress(d, p.id) ?? 0) < 100,
      projects: d.projects
        .filter((x) => x.planId === p.id && x.status !== ProjectStatus.ARCHIVED)
        .map((x) => {
          const status = displayStatus(x, now);
          return {
            id: x.id,
            name: x.name,
            status,
            closed: CLOSED_PROJECT.includes(x.status),
            progress: weightedProgress(x.tasks),
            startDate: x.startDate ?? x.createdAt,
            deadline: x.deadline,
            priority: x.priority,
            owner: fullName(x.owner),
            dependsOnId: x.dependsOnId,
            planOrder: x.planOrder,
            late: !CLOSED_PROJECT.includes(x.status) && x.deadline < now,
            tasks: x.tasks.map((t) => ({
              id: t.id,
              title: t.title,
              status: isOverdue(t, now) ? 'OVERDUE' : t.status,
              overdue: isOverdue(t, now),
              deadline: t.deadline,
              weight: t.weight,
              assignee: fullName(t.assignments[0]?.employee),
            })),
          };
        }),
    }));
    return { goals, plans };
  }

  private findings(d: Loaded, strategyId: string, year: number, now: Date): Finding[] {
    const s = d.strategies.find((x) => x.id === strategyId)!;
    const tree = this.tree(d, strategyId, year, now);
    const budget = this.budget(d, year);
    const input: AnalysisInput = {
      strategy: { id: s.id, title: s.title, startDate: s.startDate, endDate: s.endDate, owner: fullName(s.owner), progress: this.strategyProgress(d, s.id, year) },
      goals: tree.goals.map((g) => ({ id: g.id, title: g.title, deadline: g.deadline, owner: g.owner, measure: g.measure, metric: g.metric, planCount: g.planIds.length })),
      plans: tree.plans.map((p) => ({ id: p.id, title: p.title, startDate: p.startDate, endDate: p.endDate, owner: p.owner, progress: p.progress, projectCount: p.projects.length })),
      projects: tree.plans.flatMap((p) => p.projects),
      kpis: tree.goals.flatMap((g) => g.kpis),
      budget,
      overloaded: d.employees.filter((e) => e.open > OVERLOAD).map((e) => ({ name: fullName(e)!, open: e.open })),
    };
    return analyse(input, now);
  }

  /** Planned and actual expenses over the months that have both. */
  private budget(d: Loaded, year: number) {
    const rows = this.yearRows(d, year);
    const plans = new Map(d.financePlans.map((p) => [p.month, p]));
    const both = rows.filter((r) => plans.get(r.month)?.currency === r.currency);
    if (!both.length) return { plan: null, fact: null, currency: null };
    return {
      plan: both.reduce((s, r) => s + plans.get(r.month)!.expenses, 0),
      fact: both.reduce((s, r) => s + r.expenses, 0),
      currency: both[0].currency,
    };
  }

  private yearRows(d: Loaded, year: number) {
    const rows = d.finance.filter((r) => r.month.startsWith(`${year}-`));
    const currency = rows.at(-1)?.currency;
    return rows.filter((r) => r.currency === currency);
  }

  private kpiBlock(d: Loaded, year: number, period: Period, now: Date) {
    const rows: FinanceRow[] = d.finance.filter((r) => r.month <= `${year}-12`);
    const has = this.yearRows(d, year).length > 0;
    const fact = has ? financeOverview(rows, period, d.method) : null;
    const currency = fact?.currency ?? d.financePlans.at(-1)?.currency ?? null;
    const plans = new Map(d.financePlans.filter((p) => !currency || p.currency === currency).map((p) => [p.month, p]));
    const byMonth = new Map(d.finance.filter((r) => r.currency === currency).map((r) => [r.month, r]));
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
    const value = (r?: FinanceRow) => (r ? { revenue: r.revenue, expenses: r.expenses, profit: profitOf([r], d.method) } : null);
    const planValue = (month: string) => {
      const p = plans.get(month);
      return p ? { revenue: p.revenue, expenses: p.expenses, profit: p.revenue - p.expenses } : null;
    };
    // A plan is comparable only when every month of the period that has facts has a plan too.
    const inPeriod = fact ? [...byMonth.keys()].filter((m) => m >= fact.from && m <= fact.to) : [];
    const planned = inPeriod.length && inPeriod.every((m) => plans.has(m)) ? inPeriod.map((m) => planValue(m)!) : null;
    const total = (key: 'revenue' | 'expenses' | 'profit') => (planned ? planned.reduce((s, p) => s + p[key], 0) : null);
    return {
      period,
      fact,
      warnings: fact ? financeWarnings(rows, fact, year < now.getFullYear() ? new Date(year, 11, 31) : now) : [],
      plan: { revenue: total('revenue'), expenses: total('expenses'), profit: total('profit') },
      months: months.map((month) => ({
        month,
        fact: value(byMonth.get(month)),
        plan: planValue(month),
        previous: value(byMonth.get(`${year - 1}${month.slice(4)}`)),
      })),
      currency,
    };
  }

  private describe(lang: AppLang, f: Finding) {
    const advice = f.level === 'ok' ? null : adviceText(lang, f.code, f.params);
    return {
      key: f.key,
      level: f.level,
      code: f.code,
      link: f.link,
      source: sourceText(lang, f.link.kind),
      problem: problemText(lang, f.code, f.params),
      responsible: f.responsible,
      due: f.due,
      advice: advice && { reason: advice.reason, solution: advice.solution, result: advice.result, resources: advice.resources },
      canCreateTask: !!advice?.task,
    };
  }

  // ─── Questions ─────────────────────────────────────────────────────────────

  async assertStrategy(companyId: string, id: string) {
    const s = await this.prisma.strategy.findFirst({ where: { id, companyId }, select: { id: true, title: true, startDate: true, endDate: true } });
    if (!s) throw new NotFoundException('Strategy not found');
    return s;
  }

  /** Facts for the LLM; the same numbers the page shows. */
  async facts(companyId: string, strategyId: string, lang: AppLang) {
    const now = new Date();
    const d = await this.load(companyId);
    const year = now.getFullYear();
    const s = d.strategies.find((x) => x.id === strategyId);
    if (!s) throw new NotFoundException('Strategy not found');
    const tree = this.tree(d, strategyId, year, now);
    return {
      title: s.title,
      description: s.description?.slice(0, 1500) ?? null,
      period: [s.startDate.toISOString().slice(0, 10), s.endDate.toISOString().slice(0, 10)],
      progress: this.strategyProgress(d, strategyId, year),
      goals: tree.goals.map((g) => ({ title: g.title, ...g.measure, unit: g.unit, metric: g.metric, deadline: g.deadline })),
      plans: tree.plans.map((p) => ({ title: p.title, progress: p.progress, projects: p.projects.map((x) => ({ name: x.name, progress: x.progress, status: x.status, deadline: x.deadline })) })),
      findings: this.findings(d, strategyId, year, now).map((f) => ({ level: f.level, text: problemText(lang, f.code, f.params), source: f.link.kind })),
    };
  }

  /** Answer from the data alone, used when no LLM is connected. */
  async answer(companyId: string, strategyId: string, question: string, lang: AppLang): Promise<string> {
    const now = new Date();
    const d = await this.load(companyId);
    const all = this.findings(d, strategyId, now.getFullYear(), now).map((f) => ({ ...this.describe(lang, f), kind: f.link.kind }));
    const problems = all.filter((f) => f.level !== 'ok');
    const q = question.toLowerCase();
    const line = (f: (typeof all)[number]) => `• ${f.problem} [${f.source}]`;
    const fix = (f: (typeof all)[number]) => `• ${f.advice!.solution} → ${f.advice!.result}. [${f.source}]`;
    const block = (key: string, lines: string[]) => [answerText(lang, key), ...(lines.length ? lines.slice(0, 8) : [answerText(lang, 'noProblems')])].join('\n');

    if (/ресурс|захира|resource/.test(q)) return block('resources', problems.filter((f) => f.advice).map((f) => `• ${f.problem} — ${f.advice!.resources}`));
    if (/проект|лоиҳа|лоиха|project/.test(q)) return block('projects', problems.filter((f) => f.kind === 'project' || f.kind === 'plan').map(line));
    if (/цел|ҳадаф|хадаф|goal/.test(q)) return block('goals', problems.filter((f) => f.kind === 'goal').map(line));
    if (/максимальн|эффект|беҳтарин|бештар|best|most impact/.test(q)) return block('best', problems.filter((f) => f.level === 'bad' && f.advice).map(fix));
    if (/измен|сделать|что нужно|чӣ бояд|чи бояд|change|should/.test(q)) return block('change', problems.filter((f) => f.advice).map(fix));
    if (/почему|отста|чаро|ақиб|акиб|why|behind/.test(q)) return block('problems', problems.map(line));
    return [...all.slice(0, 8).map(line), '', block('change', problems.filter((f) => f.advice).slice(0, 4).map(fix))].join('\n');
  }

  /** Draft of a strategy from one sentence: facts from finance, goals measurable from the sentence. */
  async draft(companyId: string, text: string, lang: AppLang) {
    const now = new Date();
    const d = await this.load(companyId);
    const firstLine = text.split('\n').find((l) => l.trim().length > 2)?.trim() ?? text;
    const { date, rest } = parseDeadline(firstLine, now);
    const { target, unit } = parseMeasure(firstLine);
    const percent = unit === '%' && target ? target : null;
    const row = d.finance.at(-1);
    const n = (x: number | null) => (x === null ? '—' : Math.round(x).toLocaleString('en-US'));
    const profit = row ? profitOf([row], d.method) : null;
    const end = date ?? new Date(now.getFullYear() + 1, now.getMonth(), now.getDate(), 18);
    const topic = planTopic(firstLine);
    const metric: GoalMetric =
      topic === 'expenses' ? GoalMetric.EXPENSES : /прибыл|фоида|profit/i.test(firstLine) ? GoalMetric.PROFIT : topic === 'sales' ? GoalMetric.REVENUE : GoalMetric.MANUAL;
    const goals: { title: string; metric: GoalMetric; unit: string | null; startValue: number | null; targetValue: number | null }[] = [];
    const push = (m: GoalMetric, key: 'goalRevenue' | 'goalProfit' | 'goalExpenses', p: number) =>
      goals.push({ title: answerText(lang, key, { percent: p }), metric: m, unit: '%', startValue: this.actual(d, m, now.getFullYear()), targetValue: p });
    if (percent) {
      if (metric === GoalMetric.PROFIT) push(GoalMetric.PROFIT, 'goalProfit', percent);
      if (metric === GoalMetric.REVENUE) push(GoalMetric.REVENUE, 'goalRevenue', percent);
      if (metric === GoalMetric.EXPENSES) push(GoalMetric.EXPENSES, 'goalExpenses', percent);
    }
    return {
      title: goalTitle(rest) ?? firstLine.slice(0, 120),
      description: text.length > firstLine.length ? text : null,
      desiredResult: goals[0]?.title ?? null,
      currentState: row
        ? answerText(lang, 'currentFinance', { month: row.month, revenue: n(row.revenue), expenses: n(row.expenses), profit: n(profit), currency: row.currency })
        : answerText(lang, 'noFinance'),
      startDate: now,
      endDate: end,
      goals,
    };
  }

  // ─── Strategies ────────────────────────────────────────────────────────────

  async createStrategy(companyId: string, userId: string, dto: StrategyDto) {
    const { from, to } = this.range(dto.startDate, dto.endDate);
    await this.assertEmployees(companyId, [dto.ownerId]);
    const first = (await this.prisma.strategy.count({ where: { companyId, status: { not: StrategyStatus.ARCHIVED } } })) === 0;
    const s = await this.prisma.strategy.create({ data: { ...dto, companyId, startDate: from, endDate: to, isMain: first } });
    await this.log(companyId, userId, 'STRATEGY_CREATE', 'strategy', s.id, { title: [null, s.title] });
    return s;
  }

  async updateStrategy(companyId: string, userId: string, id: string, dto: UpdateStrategyDto) {
    const old = await this.prisma.strategy.findFirst({ where: { id, companyId } });
    if (!old) throw new NotFoundException('Strategy not found');
    const { force, isMain, startDate, endDate, ...rest } = dto;
    const { from, to } = this.range(startDate ?? old.startDate, endDate ?? old.endDate);
    await this.assertEmployees(companyId, [dto.ownerId]);
    if (!force && (+from !== +old.startDate || +to !== +old.endDate)) {
      const d = await this.load(companyId);
      const plans = this.plansOf(d, id);
      const projects = d.projects.filter((p) => plans.some((x) => x.id === p.planId) && !CLOSED_PROJECT.includes(p.status));
      this.refuse(strategyImpact(from, to, d.goals.filter((g) => g.strategyId === id && g.status === 'ACTIVE'), plans, projects));
    }
    const archived = rest.status === StrategyStatus.ARCHIVED;
    const saved = await this.prisma.$transaction(async (tx) => {
      if (isMain) await tx.strategy.updateMany({ where: { companyId, id: { not: id } }, data: { isMain: false } });
      return tx.strategy.update({ where: { id }, data: { ...rest, startDate: from, endDate: to, isMain: archived ? false : isMain } });
    });
    await this.log(companyId, userId, 'STRATEGY_UPDATE', 'strategy', id, diff(old, saved));
    return saved;
  }

  /** Goals survive: they only lose their strategy, and only when the owner confirmed it. */
  async removeStrategy(companyId: string, userId: string, id: string, force: boolean) {
    const s = await this.assertStrategy(companyId, id);
    const d = await this.load(companyId);
    const goals = d.goals.filter((g) => g.strategyId === id);
    const plans = this.plansOf(d, id);
    const projects = d.projects.filter((p) => plans.some((x) => x.id === p.planId));
    if (!force && goals.length) {
      this.refuse([
        ...goals.map((g): Impact => ({ code: 'goalOutside', name: g.title })),
        ...plans.map((p): Impact => ({ code: 'planOutside', name: p.title })),
        ...projects.map((p): Impact => ({ code: 'projectOutside', name: p.name })),
      ]);
    }
    await this.prisma.strategy.delete({ where: { id } });
    await this.log(companyId, userId, 'STRATEGY_DELETE', 'strategy', id, { title: [s.title, null] });
    return { deleted: true };
  }

  /** Copies the strategy with its goals. Plans and projects stay single objects and are not copied. */
  async duplicateStrategy(companyId: string, userId: string, id: string) {
    const s = await this.prisma.strategy.findFirst({ where: { id, companyId }, include: { goals: true } });
    if (!s) throw new NotFoundException('Strategy not found');
    const { id: _id, goals, createdAt: _c, updatedAt: _u, ...data } = s;
    const copy = await this.prisma.strategy.create({
      data: {
        ...data,
        title: `${s.title} (2)`.slice(0, 200),
        isMain: false,
        status: StrategyStatus.ACTIVE,
        goals: {
          create: goals
            .filter((g) => g.status !== 'CANCELLED')
            .map(({ id: _i, strategyId: _s, createdAt: _gc, updatedAt: _gu, ...g }) => ({ ...g, currentValue: null, status: 'ACTIVE' })),
        },
      },
    });
    await this.log(companyId, userId, 'STRATEGY_DUPLICATE', 'strategy', copy.id, { source: [s.title, copy.title] });
    return copy;
  }

  // ─── Goals ─────────────────────────────────────────────────────────────────

  async createGoal(companyId: string, userId: string, dto: GoalDto) {
    const s = await this.assertStrategy(companyId, dto.strategyId);
    await this.assertEmployees(companyId, [dto.ownerId]);
    const { kpiIds, deadline, ...data } = dto;
    await this.assertKpis(companyId, kpiIds);
    const due = deadline ? new Date(deadline) : s.endDate;
    const goal = await this.prisma.companyGoal.create({
      data: { ...data, companyId, deadline: due, weight: dto.weight ?? PRIORITY_WEIGHT[dto.priority ?? 'MEDIUM'], kpis: kpiIds?.length ? { connect: kpiIds.map((id) => ({ id })) } : undefined },
    });
    await this.prisma.calendarEvent.create({ data: { companyId, title: goal.title, type: CalendarEventType.DEADLINE, startAt: due } });
    await this.log(companyId, userId, 'GOAL_CREATE', 'goal', goal.id, { title: [null, goal.title] });
    return goal;
  }

  async updateGoal(companyId: string, userId: string, id: string, dto: UpdateGoalDto) {
    const old = await this.goal(companyId, id);
    if (dto.strategyId) await this.assertStrategy(companyId, dto.strategyId);
    await this.assertEmployees(companyId, [dto.ownerId]);
    const { kpiIds, deadline, ...data } = dto;
    await this.assertKpis(companyId, kpiIds);
    const saved = await this.prisma.companyGoal.update({
      where: { id },
      data: {
        ...data,
        deadline: deadline === undefined ? undefined : deadline === null ? null : new Date(deadline),
        kpis: kpiIds ? { set: kpiIds.map((k) => ({ id: k })) } : undefined,
      },
    });
    if (saved.deadline && +saved.deadline !== +(old.deadline ?? 0)) {
      await this.prisma.calendarEvent.updateMany({ where: { companyId, title: old.title, projectId: null, type: CalendarEventType.DEADLINE }, data: { startAt: saved.deadline, title: saved.title } });
    }
    await this.log(companyId, userId, 'GOAL_UPDATE', 'goal', id, diff(old, saved));
    return saved;
  }

  async removeGoal(companyId: string, userId: string, id: string) {
    const goal = await this.goal(companyId, id);
    const orphaned = await this.prisma.strategyPlan.findMany({ where: { companyId, goals: { some: { id }, none: { id: { not: id } } } }, select: { title: true } });
    if (orphaned.length) this.refuse(orphaned.map((p): Impact => ({ code: 'planOutside', name: p.title })));
    await this.prisma.companyGoal.delete({ where: { id } });
    await this.log(companyId, userId, 'GOAL_DELETE', 'goal', id, { title: [goal.title, null] });
    return { deleted: true };
  }

  // ─── Plans ─────────────────────────────────────────────────────────────────

  async createPlan(companyId: string, userId: string, dto: PlanDto) {
    const { from, to } = this.range(dto.startDate, dto.endDate);
    await this.assertEmployees(companyId, [dto.ownerId]);
    await this.assertGoals(companyId, dto.goalIds);
    const { goalIds, ...data } = dto;
    const plan = await this.prisma.strategyPlan.create({
      data: { ...data, companyId, startDate: from, endDate: to, sortOrder: await this.prisma.strategyPlan.count({ where: { companyId } }), goals: { connect: goalIds.map((id) => ({ id })) } },
    });
    await this.prisma.calendarEvent.create({ data: { companyId, title: plan.title, type: CalendarEventType.DEADLINE, startAt: to } });
    await this.log(companyId, userId, 'PLAN_CREATE', 'plan', plan.id, { title: [null, plan.title] });
    return plan;
  }

  async updatePlan(companyId: string, userId: string, id: string, dto: UpdatePlanDto) {
    const old = await this.prisma.strategyPlan.findFirst({ where: { id, companyId }, include: { projects: true, goals: { include: { strategy: true } } } });
    if (!old) throw new NotFoundException('Plan not found');
    const { force, goalIds, startDate, endDate, ...rest } = dto;
    const { from, to } = this.range(startDate ?? old.startDate, endDate ?? old.endDate);
    await this.assertEmployees(companyId, [dto.ownerId]);
    if (goalIds) await this.assertGoals(companyId, goalIds);
    if (!force && (+from !== +old.startDate || +to !== +old.endDate)) {
      const strategies = old.goals.map((g) => g.strategy).filter((s): s is NonNullable<typeof s> => !!s);
      this.refuse([
        ...old.projects
          .filter((p) => !CLOSED_PROJECT.includes(p.status) && ((p.startDate ?? p.createdAt) < from || p.deadline > to))
          .map((p): Impact => ({ code: 'projectOutside', name: p.name })),
        ...strategies.filter((s) => from < s.startDate || to > s.endDate).map((s): Impact => ({ code: 'planOutside', name: s.title })),
      ]);
    }
    const saved = await this.prisma.strategyPlan.update({
      where: { id },
      data: { ...rest, startDate: from, endDate: to, goals: goalIds ? { set: goalIds.map((g) => ({ id: g })) } : undefined },
    });
    await this.prisma.calendarEvent.updateMany({ where: { companyId, title: old.title, projectId: null, type: CalendarEventType.DEADLINE }, data: { startAt: to, title: saved.title } });
    const { projects: _p, goals: _g, ...before } = old;
    await this.log(companyId, userId, 'PLAN_UPDATE', 'plan', id, diff(before, saved));
    return saved;
  }

  async removePlan(companyId: string, userId: string, id: string, force: boolean) {
    const plan = await this.prisma.strategyPlan.findFirst({ where: { id, companyId }, include: { projects: { select: { name: true } } } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (!force && plan.projects.length) this.refuse(plan.projects.map((p): Impact => ({ code: 'projectOutside', name: p.name })));
    await this.prisma.strategyPlan.delete({ where: { id } });
    await this.log(companyId, userId, 'PLAN_DELETE', 'plan', id, { title: [plan.title, null] });
    return { deleted: true };
  }

  // ─── Projects on the roadmap ───────────────────────────────────────────────

  async updateProject(companyId: string, userId: string, id: string, dto: RoadmapProjectDto) {
    const d = await this.load(companyId);
    const old = d.projects.find((p) => p.id === id);
    if (!old) throw new NotFoundException('Project not found');
    if (dto.planId && !d.plans.some((p) => p.id === dto.planId)) throw new BadRequestException('Unknown plan');
    if (dto.dependsOnId && !d.projects.some((p) => p.id === dto.dependsOnId)) throw new BadRequestException('Unknown project');
    if (dto.dependsOnId && makesCycle(id, dto.dependsOnId, d.projects)) throw new BadRequestException('Projects would depend on each other');

    const oldFrom = old.startDate ?? old.createdAt;
    const datesChange = dto.startDate !== undefined || dto.deadline !== undefined;
    const { from, to } = datesChange ? this.range(dto.startDate ?? oldFrom, dto.deadline ?? old.deadline) : { from: oldFrom, to: old.deadline };
    const planId = dto.planId === undefined ? old.planId : dto.planId;
    const dependsOnId = dto.dependsOnId === undefined ? old.dependsOnId : dto.dependsOnId;
    if (!dto.force && (datesChange || dto.planId || dto.dependsOnId)) {
      const asImpact = (p: Loaded['projects'][number]) => ({ ...p, startDate: p.startDate ?? p.createdAt });
      this.refuse(
        projectImpact({ ...asImpact(old), dependsOnId }, from, to, d.plans.find((p) => p.id === planId) ?? null, d.projects.filter((p) => p.id !== id && !CLOSED_PROJECT.includes(p.status)).map(asImpact)),
      );
    }
    const saved = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.update({
        where: { id },
        data: { planId, dependsOnId, planOrder: dto.sortOrder, ...(datesChange ? { startDate: from, deadline: to } : {}) },
      });
      if (!datesChange) return project;
      await this.moveEvent(tx, companyId, id, old.name, to);
      if (dto.shiftTasks) {
        for (const t of old.tasks) {
          if (!t.deadline || CLOSED_TASK.includes(t.status)) continue;
          const deadline = rescale(t.deadline, oldFrom, old.deadline, from, to);
          const status = t.status === TaskStatus.OVERDUE && deadline > new Date() ? TaskStatus.IN_PROGRESS : t.status;
          await tx.task.update({ where: { id: t.id }, data: { deadline, status } });
          await this.moveEvent(tx, companyId, id, t.title, deadline);
        }
      }
      return project;
    });
    await this.log(companyId, userId, 'PROJECT_ROADMAP', 'project', id, {
      ...(datesChange ? { startDate: [oldFrom, from], deadline: [old.deadline, to] } : {}),
      ...(planId !== old.planId ? { planId: [old.planId, planId] } : {}),
      ...(dependsOnId !== old.dependsOnId ? { dependsOnId: [old.dependsOnId, dependsOnId] } : {}),
    });
    return saved;
  }

  private async moveEvent(tx: Prisma.TransactionClient, companyId: string, projectId: string, title: string, startAt: Date) {
    const { count } = await tx.calendarEvent.updateMany({ where: { companyId, projectId, title, type: CalendarEventType.DEADLINE }, data: { startAt } });
    if (!count) await tx.calendarEvent.create({ data: { companyId, projectId, title, type: CalendarEventType.DEADLINE, startAt } });
  }

  // ─── Tasks from recommendations ────────────────────────────────────────────

  /** Only a proposal: nothing is created until the owner sends the list back. */
  async proposeTasks(companyId: string, strategyId: string, keys: string[] | undefined, lang: AppLang) {
    await this.assertStrategy(companyId, strategyId);
    const now = new Date();
    const d = await this.load(companyId);
    const tree = this.tree(d, strategyId, now.getFullYear(), now);
    const open = tree.plans.flatMap((p) => p.projects.filter((x) => !x.closed).map((x) => ({ ...x, goalIds: p.goalIds })));
    const load = new Map(d.employees.map((e) => [e.id, e.open]));
    const proposals = [];
    for (const f of this.findings(d, strategyId, now.getFullYear(), now)) {
      const title = adviceText(lang, f.code, f.params)?.task;
      if (f.level === 'ok' || !title || (keys && !keys.includes(f.key))) continue;
      const project = f.link.kind === 'project' ? open.find((p) => p.id === f.link.id) : open.find((p) => p.goalIds.includes(f.link.id ?? ''));
      // The same recommendation must not produce the same task twice.
      if (!project || project.tasks.some((t) => t.title === title.slice(0, 200) && !CLOSED_TASK.includes(t.status as TaskStatus))) continue;
      const responsible = d.employees.find((e) => fullName(e) === f.responsible);
      const [free] = [...d.employees].sort((a, b) => load.get(a.id)! - load.get(b.id)!);
      const employee = responsible ?? free ?? null;
      if (employee) load.set(employee.id, load.get(employee.id)! + 1);
      const week = new Date(+now + 7 * DAY_MS);
      const deadline = project.deadline > now && project.deadline < week ? project.deadline : week;
      proposals.push({ key: f.key, title: title.slice(0, 200), projectId: project.id, project: project.name, employeeId: employee?.id ?? null, deadline, problem: problemText(lang, f.code, f.params), source: sourceText(lang, f.link.kind) });
    }
    return proposals.slice(0, 15);
  }

  async createTasks(companyId: string, userId: string, dto: NewTasksDto) {
    const projectIds = [...new Set(dto.tasks.map((t) => t.projectId))];
    const projects = await this.prisma.project.findMany({ where: { companyId, id: { in: projectIds } }, select: { id: true } });
    if (projects.length !== projectIds.length) throw new BadRequestException('Unknown project');
    await this.assertEmployees(companyId, dto.tasks.map((t) => t.employeeId));
    const created = await this.prisma.$transaction(
      async (tx) => {
        const list = [];
        for (const t of dto.tasks) {
          const deadline = new Date(t.deadline);
          const task = await tx.task.create({
            data: {
              projectId: t.projectId,
              title: t.title,
              deadline,
              weight: t.weight ?? 1,
              aiGenerated: true,
              sortOrder: await tx.task.count({ where: { projectId: t.projectId } }),
              status: t.employeeId ? TaskStatus.ASSIGNED : TaskStatus.PENDING,
              assignments: t.employeeId ? { create: { employeeId: t.employeeId, assignedBy: userId } } : undefined,
            },
            include: { assignments: { include: { employee: { select: { id: true, firstName: true } } } } },
          });
          await tx.calendarEvent.create({ data: { companyId, title: t.title, type: CalendarEventType.DEADLINE, startAt: deadline, projectId: t.projectId, employeeId: t.employeeId ?? undefined } });
          list.push(task);
        }
        for (const id of projectIds) await refreshProject(tx, id);
        return list;
      },
      { timeout: 20_000 },
    );
    const lang = await this.context.getAiLanguage(companyId);
    for (const task of created) {
      const e = task.assignments[0]?.employee;
      if (!e) continue;
      const text = this.context.buildTaskAssignmentMessage(lang, { name: e.firstName, instruction: task.title, title: task.title, deadlineStr: task.deadline!.toLocaleDateString(this.context.localeForLang(lang)) });
      await this.notifications
        .send(e.id, NotificationType.TASK_ASSIGNMENT, 'New Task Assignment', text, [NotificationChannel.IN_APP])
        .catch((err) => this.logger.error('Task notification failed', err));
    }
    await this.log(companyId, userId, 'STRATEGY_TASKS_CREATE', 'strategy_tasks', created[0].id, { tasks: [null, created.map((t) => t.title)] });
    return { created: created.length };
  }

  async saveFinancePlan(companyId: string, userId: string, dto: FinancePlansDto) {
    await this.prisma.$transaction(
      dto.months.map(({ month, ...v }) => this.prisma.financePlan.upsert({ where: { companyId_month: { companyId, month } }, create: { companyId, month, ...v }, update: v })),
    );
    await this.log(companyId, userId, 'FINANCE_PLAN', 'finance_plan', dto.months[0].month, { months: [null, dto.months.map((m) => m.month)] });
    return { saved: dto.months.length };
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  /** 409 with the list of what would be affected; the owner repeats the request with force. */
  private refuse(impacts: Impact[]) {
    if (impacts.length) throw new ConflictException({ message: 'Other objects are affected', impacts: impacts.slice(0, 30) });
  }

  private range(start: string | Date, end: string | Date) {
    const from = new Date(start);
    const to = new Date(end);
    if (+to <= +from) throw new BadRequestException('The end must be after the start');
    return { from, to };
  }

  private async goal(companyId: string, id: string): Promise<CompanyGoal> {
    const goal = await this.prisma.companyGoal.findFirst({ where: { id, companyId } });
    if (!goal) throw new NotFoundException('Goal not found');
    return goal;
  }

  private async assertEmployees(companyId: string, ids: (string | null | undefined)[]) {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (unique.length && (await this.prisma.employee.count({ where: { companyId, id: { in: unique } } })) !== unique.length) throw new BadRequestException('Unknown employee');
  }

  private async assertGoals(companyId: string, ids: string[]) {
    const unique = [...new Set(ids)];
    if ((await this.prisma.companyGoal.count({ where: { companyId, id: { in: unique } } })) !== unique.length) throw new BadRequestException('Unknown goal');
  }

  private async assertKpis(companyId: string, ids?: string[]) {
    const unique = [...new Set(ids ?? [])];
    if (unique.length && (await this.prisma.employeeKpi.count({ where: { companyId, id: { in: unique } } })) !== unique.length) throw new BadRequestException('Unknown KPI');
  }

  private log(companyId: string, userId: string, action: string, targetType: string, targetId: string, changes: Record<string, unknown>) {
    return this.ops.audit({ companyId, actorUserId: userId, action, targetType, targetId, metadata: { changes: JSON.parse(JSON.stringify(changes)) as Record<string, unknown> } });
  }
}

/** Changed fields only: { field: [old, new] }. */
function diff(before: object, after: object): Record<string, [unknown, unknown]> {
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  const plain = (v: unknown) => (v instanceof Date ? v.toISOString() : v);
  return Object.fromEntries(
    Object.keys(b)
      .filter((k) => k !== 'updatedAt' && k in a && plain(a[k]) !== plain(b[k]) && (typeof b[k] !== 'object' || b[k] === null || b[k] instanceof Date))
      .map((k) => [k, [plain(a[k]), plain(b[k])]]),
  );
}

function localDay(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
