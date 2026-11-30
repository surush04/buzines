import { isOverdue, weightedProgress } from '../../common/project-progress';

export interface RecTask {
  id: string;
  title: string;
  status: string;
  weight: number;
  deadline: Date | null;
  assignee: string | null;
  /** Last message of the assignee about the task. */
  lastReport: string | null;
}

export interface RecProject {
  id: string;
  name: string;
  status: string;
  deadline: Date;
  owner: string | null;
  tasks: RecTask[];
}

/** Problem, evidence, action, responsible, due date and expected result, all taken from the data. */
export interface Recommendation {
  code: 'overdueTask' | 'blockedTask' | 'unassigned' | 'projectLate' | 'loss' | 'kpiBelow';
  severity: 'high' | 'medium';
  projectId: string | null;
  params: Record<string, string | number>;
  responsible: string | null;
  due: Date;
  /** Project progress after the action, when it can be computed. */
  expectedProgress: number | null;
  link: string;
}

const DAY_MS = 24 * 3600_000;

/** Friday evening of this week, or two days ahead when that is too close. */
export function weekEnd(now: Date): Date {
  const d = new Date(now);
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  d.setHours(18, 0, 0, 0);
  if (+d - +now < DAY_MS) d.setTime(+d + 3 * DAY_MS);
  return d;
}

export function buildRecommendations(
  input: {
    projects: RecProject[];
    finance: { profit: number | null; currency: string; to: string } | null;
    kpis: { name: string; employee: string; planValue: number | null; factValue: number | null }[];
  },
  now = new Date(),
): Recommendation[] {
  const due = weekEnd(now);
  const list: Recommendation[] = [];
  for (const p of input.projects) {
    if (['COMPLETED', 'CANCELLED', 'ARCHIVED', 'ON_HOLD'].includes(p.status)) continue;
    const after = (ids: string[]) => weightedProgress(p.tasks.map((t) => (ids.includes(t.id) ? { ...t, status: 'COMPLETED' } : t)));
    const base = { projectId: p.id, due, link: `/commands?project=${p.id}` };
    for (const t of p.tasks) {
      if (t.status === 'BLOCKED') {
        list.push({ ...base, code: 'blockedTask', severity: 'high', params: { task: t.title, project: p.name, reason: t.lastReport ?? '—' }, responsible: t.assignee ?? p.owner, expectedProgress: after([t.id]) });
      } else if (isOverdue(t, now)) {
        const days = t.deadline ? Math.max(1, Math.ceil((+now - +t.deadline) / DAY_MS)) : 1;
        list.push({ ...base, code: 'overdueTask', severity: 'high', params: { task: t.title, project: p.name, days, report: t.lastReport ?? '—' }, responsible: t.assignee ?? p.owner, expectedProgress: after([t.id]) });
      }
    }
    const free = p.tasks.filter((t) => !t.assignee && !['COMPLETED', 'CANCELLED'].includes(t.status));
    if (free.length) {
      list.push({ ...base, code: 'unassigned', severity: 'medium', params: { count: free.length, project: p.name, task: free[0].title }, responsible: p.owner, expectedProgress: null });
    }
    if (p.deadline < now) {
      list.push({ ...base, code: 'projectLate', severity: 'high', params: { project: p.name, days: Math.ceil((+now - +p.deadline) / DAY_MS), percent: weightedProgress(p.tasks) }, responsible: p.owner, expectedProgress: null });
    }
  }
  if (input.finance && input.finance.profit !== null && input.finance.profit < 0) {
    list.push({ code: 'loss', severity: 'high', projectId: null, params: { amount: Math.round(-input.finance.profit), currency: input.finance.currency, month: input.finance.to }, responsible: null, due, expectedProgress: null, link: '/finance?view=profit' });
  }
  for (const k of input.kpis) {
    if (!k.planValue || k.planValue <= 0 || k.factValue === null) continue;
    const gap = Math.round(((k.planValue - k.factValue) / k.planValue) * 100);
    if (gap < 10) continue;
    list.push({ code: 'kpiBelow', severity: gap >= 25 ? 'high' : 'medium', projectId: null, params: { name: k.name, plan: k.planValue, fact: k.factValue, percent: gap }, responsible: k.employee, due, expectedProgress: null, link: '/ai-manager' });
  }
  return list.sort((a, b) => Number(a.severity === 'medium') - Number(b.severity === 'medium')).slice(0, 20);
}
