/** Pure calculations behind the owner's dashboard. */
import { displayStatus, isOverdue, weightedProgress } from '../../common/project-progress';

export type Period = 'month' | 'quarter' | 'year';

export interface ExpenseItem {
  name: string;
  amount: number;
}

export interface FinanceRow {
  month: string;
  revenue: number;
  expenses: number;
  currency: string;
  expenseItems?: unknown;
  cogs?: number | null;
  taxes?: number | null;
  updatedAt?: Date;
}

export type MarginMethod = 'GROSS' | 'OPERATING' | 'NET';

export interface TaskRow {
  status: string;
  deadline: Date | null;
  weight?: number;
  completedAt?: Date | null;
}

const PERIOD_MONTHS: Record<Period, number> = { month: 1, quarter: 3, year: 12 };
const CLOSED = ['COMPLETED', 'CANCELLED', 'ARCHIVED'];

export const isDone = (t: TaskRow) => t.status === 'COMPLETED';

export function readItems(value: unknown): ExpenseItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (x): x is ExpenseItem => !!x && typeof x.name === 'string' && typeof x.amount === 'number' && Number.isFinite(x.amount),
  );
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Profit by the chosen method; null when the numbers that method needs were not entered. */
export function profitOf(rows: FinanceRow[], method: MarginMethod): number | null {
  const sum = (pick: (r: FinanceRow) => number | null | undefined) => {
    let total = 0;
    for (const r of rows) {
      const value = pick(r);
      if (value === null || value === undefined) return null;
      total += value;
    }
    return total;
  };
  const revenue = sum((r) => r.revenue)!;
  if (method === 'GROSS') {
    const cogs = sum((r) => r.cogs);
    return cogs === null ? null : revenue - cogs;
  }
  const operating = revenue - sum((r) => r.expenses)!;
  if (method === 'OPERATING') return operating;
  const taxes = sum((r) => r.taxes);
  return taxes === null ? null : operating - taxes;
}

function totals(rows: FinanceRow[], method: MarginMethod) {
  const revenue = rows.reduce((s, r) => s + r.revenue, 0);
  const expenses = rows.reduce((s, r) => s + r.expenses, 0);
  const profit = profitOf(rows, method);
  return { revenue, expenses, profit, margin: revenue && profit !== null ? (profit / revenue) * 100 : null };
}

/** The period ends with the latest month that has data. */
export function financeOverview(all: FinanceRow[], period: Period, method: MarginMethod = 'OPERATING') {
  if (!all.length) return null;
  const sorted = [...all].sort((a, b) => a.month.localeCompare(b.month));
  const last = sorted[sorted.length - 1];
  // Amounts in different currencies cannot be added up.
  const rows = sorted.filter((r) => r.currency === last.currency);
  const size = PERIOD_MONTHS[period];
  const from = shiftMonth(last.month, 1 - size);
  const previousFrom = shiftMonth(from, -size);
  const current = rows.filter((r) => r.month >= from);
  const previous = rows.filter((r) => r.month >= previousFrom && r.month < from);

  const now = totals(current, method);
  // Comparing three months with one would report growth that did not happen.
  const before = previous.length && previous.length === current.length ? totals(previous, method) : null;
  const change = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null);

  const byName = new Map<string, number>();
  for (const row of current) {
    const items = readItems(row.expenseItems);
    items.forEach((i) => byName.set(i.name, (byName.get(i.name) ?? 0) + i.amount));
    const rest = row.expenses - items.reduce((s, i) => s + i.amount, 0);
    if (rest > 0.005) byName.set('', (byName.get('') ?? 0) + rest);
  }

  return {
    currency: last.currency,
    method,
    from: current[0].month,
    to: last.month,
    ...now,
    change: before && {
      revenue: change(now.revenue, before.revenue),
      expenses: change(now.expenses, before.expenses),
      profit: now.profit !== null && before.profit !== null ? change(now.profit, before.profit) : null,
      /** Percentage points. */
      margin: now.margin !== null && before.margin !== null ? now.margin - before.margin : null,
    },
    /** An empty name stands for expenses without a category. */
    categories: [...byName].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    series: rows.slice(-12).map((r) => ({ month: r.month, revenue: r.revenue, expenses: r.expenses, profit: profitOf([r], method) })),
  };
}

export type FinanceWarning = 'stale' | 'gaps' | 'mixedCurrency' | 'methodIncomplete';

export function financeWarnings(all: FinanceRow[], f: NonNullable<ReturnType<typeof financeOverview>>, now = new Date()): FinanceWarning[] {
  const warnings: FinanceWarning[] = [];
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  // The current month is still running, so the last closed one is enough.
  if (f.to < shiftMonth(thisMonth, -1)) warnings.push('stale');
  const months = all.filter((r) => r.currency === f.currency).map((r) => r.month).sort();
  if (months.some((m, i) => i > 0 && shiftMonth(months[i - 1], 1) !== m)) warnings.push('gaps');
  if (all.some((r) => r.currency !== f.currency)) warnings.push('mixedCurrency');
  if (f.profit === null) warnings.push('methodIncomplete');
  return warnings;
}

/** Hour of the day in a time zone; an unknown zone counts as UTC. */
export function hourIn(timeZone: string, now = new Date()): number {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(now));
  } catch {
    return now.getUTCHours();
  }
}

export interface ProjectRow {
  id: string;
  name: string;
  status: string;
  progress: number;
  deadline: Date;
  createdAt: Date;
  tasks: TaskRow[];
}

export function projectOverview(projects: ProjectRow[], now = new Date()) {
  const fresh = new Date(+now - 14 * 24 * 3600_000);
  const cards = projects.map((p) => {
    const status = displayStatus(p, now);
    const overdue = p.tasks.filter((t) => isOverdue(t, now)).length;
    const blocked = p.tasks.filter((t) => t.status === 'BLOCKED').length;
    const open = !CLOSED.includes(p.status);
    return {
      id: p.id,
      name: p.name,
      status: p.status,
      progress: weightedProgress(p.tasks),
      deadline: p.deadline,
      overdue,
      blocked,
      late: open && p.deadline < now,
      active: open,
      isNew: p.createdAt >= fresh,
      problem: status === 'attention',
    };
  });
  const count = (key: 'active' | 'isNew' | 'problem') => cards.filter((c) => c[key]).length;
  return { cards, active: count('active'), fresh: count('isNew'), problem: count('problem') };
}

export interface MemberRow {
  id: string;
  name: string;
  department: string | null;
  tasks: TaskRow[];
  kpis: { planValue: number | null; factValue: number | null }[];
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const rounded = (x: number | null) => (x === null ? null : Math.round(x));

export const kpiScore = (k: { planValue: number | null; factValue: number | null }) =>
  k.planValue && k.planValue > 0 && k.factValue !== null ? Math.min(100, Math.max(0, (k.factValue / k.planValue) * 100)) : null;

function group(members: MemberRow[], now: Date) {
  const tasks = members.flatMap((m) => m.tasks).filter((t) => t.status !== 'CANCELLED');
  const done = tasks.filter(isDone).length;
  const overdue = tasks.filter((t) => isOverdue(t, now)).length;
  const kpi = mean(members.flatMap((m) => m.kpis).map(kpiScore).filter((x): x is number => x !== null));
  // Tasks that are not due yet say nothing about efficiency.
  const due = done + overdue;
  const completion = due ? (done / due) * 100 : null;
  const score = mean([kpi, completion].filter((x): x is number => x !== null));
  return { people: members.length, total: tasks.length, done, overdue, kpi: rounded(kpi), score: rounded(score) };
}

export function teamOverview(members: MemberRow[], now = new Date()) {
  const names = [...new Set(members.map((m) => m.department))];
  return {
    ...group(members, now),
    departments: names
      .map((name) => ({ name, ...group(members.filter((m) => m.department === name), now) }))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
    members: members
      .map((m) => ({ id: m.id, name: m.name, department: m.department, ...group([m], now) }))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
  };
}

export interface Alert {
  kind: 'critical' | 'overdue' | 'kpi' | 'recommendation';
  code: string;
  severity: 'high' | 'medium' | 'low';
  params: Record<string, string | number>;
  link: string;
}

/** Facts only: each alert names the numbers it was derived from. */
export function buildAlerts(input: {
  projects: ReturnType<typeof projectOverview>;
  team: ReturnType<typeof teamOverview>;
  finance: ReturnType<typeof financeOverview>;
  kpis: { name: string; employee: string; planValue: number | null; factValue: number | null }[];
  pendingReports: number;
  pendingDecisions: number;
}): Alert[] {
  const { projects, team, finance } = input;
  const alerts: Alert[] = [];
  if (finance && finance.profit !== null && finance.profit < 0) {
    alerts.push({ kind: 'critical', code: 'loss', severity: 'high', params: { amount: Math.round(-finance.profit), currency: finance.currency }, link: '/finance' });
  }
  if (finance?.change?.revenue != null && finance.change.revenue <= -10) {
    alerts.push({ kind: 'critical', code: 'revenueDrop', severity: 'high', params: { percent: Math.round(-finance.change.revenue) }, link: '/finance' });
  }
  if (finance?.change?.expenses != null && finance.change.expenses >= 15) {
    alerts.push({ kind: 'critical', code: 'expenseGrowth', severity: 'medium', params: { percent: Math.round(finance.change.expenses) }, link: '/finance' });
  }
  for (const p of projects.cards.filter((c) => c.problem)) {
    alerts.push({
      kind: 'critical',
      code: p.late ? 'projectLate' : 'projectProblem',
      severity: p.late ? 'high' : 'medium',
      params: { name: p.name, overdue: p.overdue, blocked: p.blocked },
      link: `/commands?project=${p.id}`,
    });
  }
  if (team.overdue) alerts.push({ kind: 'overdue', code: 'overdue', severity: 'high', params: { count: team.overdue }, link: '/commands' });
  for (const k of input.kpis) {
    if (!k.planValue || k.planValue <= 0 || k.factValue === null) continue;
    const gap = Math.round(((k.factValue - k.planValue) / k.planValue) * 100);
    if (Math.abs(gap) < 10) continue;
    alerts.push({
      kind: 'kpi',
      code: gap < 0 ? 'kpiBelow' : 'kpiAbove',
      severity: gap <= -25 ? 'high' : gap < 0 ? 'medium' : 'low',
      params: { name: k.name, employee: k.employee, percent: Math.abs(gap) },
      link: '/ai-manager',
    });
  }
  if (input.pendingReports) alerts.push({ kind: 'recommendation', code: 'review', severity: 'medium', params: { count: input.pendingReports }, link: '/os?tab=verify' });
  if (input.pendingDecisions) alerts.push({ kind: 'recommendation', code: 'decide', severity: 'medium', params: { count: input.pendingDecisions }, link: '/ai-manager' });
  if (!finance) alerts.push({ kind: 'recommendation', code: 'addFinance', severity: 'low', params: {}, link: '/finance' });
  if (!input.kpis.length) alerts.push({ kind: 'recommendation', code: 'addKpi', severity: 'low', params: {}, link: '/ai-manager' });
  const order = { high: 0, medium: 1, low: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}
