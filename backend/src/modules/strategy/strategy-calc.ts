/** Pure calculations of the strategy section. Nothing here invents a value: no data means null. */

export type Metric = 'MANUAL' | 'REVENUE' | 'PROFIT' | 'EXPENSES';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export const PRIORITY_WEIGHT: Record<string, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const DAY_MS = 24 * 3600_000;

export interface GoalInput {
  metric: Metric;
  unit: string | null;
  startValue: number | null;
  targetValue: number | null;
  currentValue: number | null;
}

export interface GoalMeasure {
  start: number | null;
  /** Target in the units of the metric: a "25%" goal on revenue becomes money. */
  target: number | null;
  current: number | null;
  /** 0..100; null when the data needed is missing. */
  progress: number | null;
  source: 'finance' | 'manual' | 'projects' | null;
}

const clamp = (x: number) => Math.min(100, Math.max(0, Math.round(x)));

export function weightedMean(items: { value: number | null; weight: number }[]): number | null {
  const known = items.filter((i): i is { value: number; weight: number } => i.value !== null && i.weight > 0);
  const total = known.reduce((s, i) => s + i.weight, 0);
  return total ? known.reduce((s, i) => s + i.value * i.weight, 0) / total : null;
}

/** Actual value and achieved share are different things; both are returned. */
export function measureGoal(goal: GoalInput, actual: number | null, projectsProgress: number | null): GoalMeasure {
  const finance = goal.metric !== 'MANUAL';
  const current = finance ? actual : goal.currentValue;
  const start = goal.startValue;
  let target = goal.targetValue;
  if (finance && target !== null && goal.unit === '%') {
    // "Raise revenue by 25%" and "cut expenses by 10%" are relative to the starting value.
    const sign = goal.metric === 'EXPENSES' ? -1 : 1;
    target = start === null ? null : start + sign * Math.abs(start) * (target / 100);
  }
  if (current !== null && target !== null) {
    const from = start ?? 0;
    const progress = target === from ? (current >= target ? 100 : 0) : clamp(((current - from) / (target - from)) * 100);
    return { start, target, current, progress, source: finance ? 'finance' : 'manual' };
  }
  // Without a measurement, confirmed project results are the only evidence. A finance goal needs its source.
  if (!finance && projectsProgress !== null) return { start, target, current, progress: clamp(projectsProgress), source: 'projects' };
  return { start, target, current, progress: null, source: null };
}

/** Share of the period that has passed, 0..100. */
export function elapsed(start: Date, end: Date, now: Date): number {
  if (+end <= +start) return now >= end ? 100 : 0;
  return Math.min(100, Math.max(0, ((+now - +start) / (+end - +start)) * 100));
}

export const isBehind = (progress: number | null, start: Date, end: Date, now: Date) =>
  progress !== null && progress < 100 && progress + 10 < elapsed(start, end, now);

export interface ImpactProject {
  id: string;
  name: string;
  startDate: Date | null;
  deadline: Date;
  dependsOnId: string | null;
  tasks: { title: string; deadline: Date | null; status: string }[];
}

export interface Impact {
  code: 'goalOutside' | 'planOutside' | 'projectOutside' | 'taskOutside' | 'dependent' | 'dependency';
  name: string;
}

const outside = (start: Date | null, end: Date | null, from: Date, to: Date) =>
  (!!start && start < from) || (!!end && end > to);

export function strategyImpact(
  from: Date,
  to: Date,
  goals: { title: string; deadline: Date | null }[],
  plans: { title: string; startDate: Date; endDate: Date }[],
  projects: ImpactProject[],
): Impact[] {
  return [
    ...goals.filter((g) => outside(null, g.deadline, from, to)).map((g): Impact => ({ code: 'goalOutside', name: g.title })),
    ...plans.filter((p) => outside(p.startDate, p.endDate, from, to)).map((p): Impact => ({ code: 'planOutside', name: p.title })),
    ...projects.filter((p) => outside(p.startDate, p.deadline, from, to)).map((p): Impact => ({ code: 'projectOutside', name: p.name })),
  ];
}

export function projectImpact(
  project: ImpactProject,
  from: Date,
  to: Date,
  plan: { title: string; startDate: Date; endDate: Date } | null,
  others: ImpactProject[],
): Impact[] {
  const open = project.tasks.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status));
  const impacts: Impact[] = open
    .filter((t) => t.deadline && (t.deadline > to || t.deadline < from))
    .map((t) => ({ code: 'taskOutside', name: t.title }));
  if (plan && outside(from, to, plan.startDate, plan.endDate)) impacts.push({ code: 'planOutside', name: plan.title });
  for (const o of others) {
    if (o.dependsOnId === project.id && o.startDate && o.startDate < to) impacts.push({ code: 'dependent', name: o.name });
    if (project.dependsOnId === o.id && o.deadline > from) impacts.push({ code: 'dependency', name: o.name });
  }
  return impacts;
}

/** Following dependsOn from `to` must never lead back to `id`. */
export function makesCycle(id: string, to: string | null, projects: { id: string; dependsOnId: string | null }[]): boolean {
  const next = new Map(projects.map((p) => [p.id, p.dependsOnId]));
  for (let at = to, hops = 0; at && hops <= projects.length; at = next.get(at) ?? null, hops++) {
    if (at === id) return true;
  }
  return false;
}

/** Moves a date of the old period to the same relative place of the new one. */
export function rescale(date: Date, from: Date, to: Date, newFrom: Date, newTo: Date): Date {
  const share = Math.min(1, Math.max(0, +to > +from ? (+date - +from) / (+to - +from) : 1));
  return new Date(+newFrom + share * (+newTo - +newFrom));
}

// ─── Analysis ────────────────────────────────────────────────────────────────

export interface AnalysisTask {
  id: string;
  title: string;
  status: string;
  overdue: boolean;
  assignee: string | null;
}

export interface AnalysisInput {
  strategy: { id: string; title: string; startDate: Date; endDate: Date; owner: string | null; progress: number | null };
  goals: {
    id: string;
    title: string;
    deadline: Date | null;
    owner: string | null;
    measure: GoalMeasure;
    metric: Metric;
    planCount: number;
  }[];
  plans: { id: string; title: string; startDate: Date; endDate: Date; owner: string | null; progress: number | null; projectCount: number }[];
  projects: {
    id: string;
    name: string;
    startDate: Date;
    deadline: Date;
    owner: string | null;
    progress: number;
    closed: boolean;
    tasks: AnalysisTask[];
  }[];
  kpis: { id: string; name: string; employee: string; plan: number | null; fact: number | null }[];
  budget: { plan: number | null; fact: number | null; currency: string | null };
  overloaded: { name: string; open: number }[];
}

export type LinkKind = 'strategy' | 'goal' | 'plan' | 'project' | 'kpi' | 'finance' | 'team';

export interface Finding {
  /** Stable within one analysis, so that the page can refer to it. */
  key: string;
  level: 'ok' | 'warn' | 'bad';
  code: string;
  params: Record<string, string | number>;
  link: { kind: LinkKind; id: string | null };
  /** Set for problems that can be acted on. */
  responsible: string | null;
  due: Date | null;
}

export function analyse(d: AnalysisInput, now: Date): Finding[] {
  const list: Finding[] = [];
  const add = (
    level: Finding['level'],
    code: string,
    kind: LinkKind,
    id: string | null,
    params: Finding['params'] = {},
    responsible: string | null = null,
    due: Date | null = null,
  ) => list.push({ key: `${code}:${id ?? ''}:${params.name ?? ''}`, level, code, params, link: { kind, id }, responsible, due });

  const s = d.strategy;
  const passed = Math.round(elapsed(s.startDate, s.endDate, now));
  if (!d.goals.length) add('bad', 'noGoals', 'strategy', s.id, {}, s.owner);
  if (s.progress === null) {
    if (d.goals.length) add('warn', 'noProgressData', 'strategy', s.id, {}, s.owner);
  } else if (isBehind(s.progress, s.startDate, s.endDate, now)) {
    add('bad', 'strategyBehind', 'strategy', s.id, { percent: s.progress, passed }, s.owner, s.endDate);
  } else add('ok', 'strategyOnTrack', 'strategy', s.id, { percent: s.progress, passed });

  for (const g of d.goals) {
    const base = { name: g.title };
    if (g.measure.progress === null) {
      add('warn', g.metric === 'MANUAL' ? 'goalNoValue' : 'goalNoFinance', 'goal', g.id, base, g.owner);
    } else if (g.measure.progress >= 100) add('ok', 'goalDone', 'goal', g.id, base);
    else if (g.deadline && g.deadline < now) add('bad', 'goalMissed', 'goal', g.id, { ...base, percent: g.measure.progress }, g.owner, g.deadline);
    else if (g.deadline && isBehind(g.measure.progress, s.startDate, g.deadline, now)) {
      add('bad', 'goalBehind', 'goal', g.id, { ...base, percent: g.measure.progress, passed: Math.round(elapsed(s.startDate, g.deadline, now)) }, g.owner, g.deadline);
    } else add('ok', 'goalOnTrack', 'goal', g.id, { ...base, percent: g.measure.progress });
    if (!g.planCount) add('warn', 'goalNoPlan', 'goal', g.id, base, g.owner, g.deadline);
  }
  for (const p of d.plans) {
    if (!p.projectCount) add('warn', 'planNoProjects', 'plan', p.id, { name: p.title }, p.owner, p.endDate);
    else if (isBehind(p.progress, p.startDate, p.endDate, now)) {
      add('bad', 'planBehind', 'plan', p.id, { name: p.title, percent: p.progress ?? 0, passed: Math.round(elapsed(p.startDate, p.endDate, now)) }, p.owner, p.endDate);
    }
  }
  for (const p of d.projects) {
    if (p.closed) continue;
    const overdue = p.tasks.filter((t) => t.overdue);
    const blocked = p.tasks.filter((t) => t.status === 'BLOCKED');
    const free = p.tasks.filter((t) => !t.assignee && !['COMPLETED', 'CANCELLED'].includes(t.status));
    const base = { name: p.name };
    if (p.deadline < now) add('bad', 'projectLate', 'project', p.id, { ...base, days: Math.ceil((+now - +p.deadline) / DAY_MS), percent: p.progress }, p.owner, p.deadline);
    else if (isBehind(p.progress, p.startDate, p.deadline, now)) add('bad', 'projectBehind', 'project', p.id, { ...base, percent: p.progress, passed: Math.round(elapsed(p.startDate, p.deadline, now)) }, p.owner, p.deadline);
    if (overdue.length) add('bad', 'tasksOverdue', 'project', p.id, { ...base, count: overdue.length, task: overdue[0].title }, overdue[0].assignee ?? p.owner);
    if (blocked.length) add('bad', 'tasksBlocked', 'project', p.id, { ...base, count: blocked.length, task: blocked[0].title }, blocked[0].assignee ?? p.owner);
    if (free.length) add('warn', 'tasksUnassigned', 'project', p.id, { ...base, count: free.length, task: free[0].title }, p.owner);
    if (!p.tasks.length) add('warn', 'projectNoTasks', 'project', p.id, base, p.owner, p.deadline);
  }
  for (const k of d.kpis) {
    if (k.plan === null || k.plan <= 0 || k.fact === null) continue;
    const gap = Math.round(((k.plan - k.fact) / k.plan) * 100);
    if (gap >= 10) add('bad', 'kpiBelow', 'kpi', k.id, { name: k.name, plan: k.plan, fact: k.fact, percent: gap }, k.employee);
    else add('ok', 'kpiOk', 'kpi', k.id, { name: k.name, plan: k.plan, fact: k.fact });
  }
  const { plan, fact, currency } = d.budget;
  if (plan !== null && fact !== null && plan > 0) {
    const over = Math.round(((fact - plan) / plan) * 100);
    if (over >= 1) add(over >= 10 ? 'bad' : 'warn', 'budgetOver', 'finance', null, { percent: over, plan: Math.round(plan), fact: Math.round(fact), currency: currency ?? '' });
    else add('ok', 'budgetOk', 'finance', null, { plan: Math.round(plan), fact: Math.round(fact), currency: currency ?? '' });
  }
  for (const o of d.overloaded) add('warn', 'overloaded', 'team', null, { name: o.name, count: o.open }, o.name);

  const order = { bad: 0, warn: 1, ok: 2 };
  return list.sort((a, b) => order[a.level] - order[b.level]);
}

export interface TimelineCell {
  label: string;
  from: Date;
  to: Date;
}

/** Share of done KPIs and finance plan, capped at 100 each; null when nothing is measured. */
export function kpiAttainment(kpis: { plan: number | null; fact: number | null }[]): number | null {
  const known = kpis.filter((k) => k.plan !== null && k.plan > 0 && k.fact !== null);
  if (!known.length) return null;
  return Math.round(known.reduce((s, k) => s + Math.min(100, Math.max(0, (k.fact! / k.plan!) * 100)), 0) / known.length);
}
