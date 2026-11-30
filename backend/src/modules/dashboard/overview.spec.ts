import { buildAlerts, financeOverview, financeWarnings, hourIn, profitOf, projectOverview, shiftMonth, teamOverview } from './overview';

import { buildRecommendations } from './recommendations';

const now = new Date(2026, 10, 29);
const row = (month: string, revenue: number, expenses: number, currency = 'TJS', expenseItems: unknown = []) => ({ month, revenue, expenses, currency, expenseItems });

describe('financeOverview', () => {
  it('is null without data', () => expect(financeOverview([], 'month')).toBeNull());

  it('compares with the previous month and never mixes currencies', () => {
    const f = financeOverview([row('2026-09', 999, 1, 'USD'), row('2026-10', 100, 80), row('2026-11', 120, 60)], 'month')!;
    expect(f).toMatchObject({ revenue: 120, profit: 60, margin: 50, from: '2026-11' });
    expect(f.change).toMatchObject({ revenue: 20, expenses: -25, profit: 200, margin: 30 });
    expect(f.series).toHaveLength(2);
  });

  it('does not compare periods of different length', () => {
    const rows = ['08', '09', '10', '11'].map((m) => row(`2026-${m}`, 100, 50));
    expect(financeOverview(rows, 'quarter')!.revenue).toBe(300);
    expect(financeOverview(rows, 'quarter')!.change).toBeNull();
  });

  it('groups categories and keeps the uncategorised rest', () => {
    const f = financeOverview([row('2026-11', 100, 60, 'TJS', [{ name: 'Иҷора', amount: 40 }, { bad: 1 }])], 'month')!;
    expect(f.categories).toEqual([{ name: 'Иҷора', amount: 40 }, { name: '', amount: 20 }]);
  });

  it('calculates profit by method and refuses to guess', () => {
    const r = { ...row('2026-11', 100, 60), cogs: 30, taxes: null };
    expect([profitOf([r], 'GROSS'), profitOf([r], 'OPERATING'), profitOf([r], 'NET')]).toEqual([70, 40, null]);
    expect(financeOverview([r], 'month', 'NET')).toMatchObject({ profit: null, margin: null, method: 'NET' });
  });

  it('warns about stale, incomplete and mixed data', () => {
    const rows = [row('2026-06', 1, 1), row('2026-08', 1, 1), row('2026-07', 1, 1, 'USD')];
    const f = financeOverview(rows, 'month', 'NET')!;
    expect(financeWarnings(rows, f, now)).toEqual(['stale', 'gaps', 'mixedCurrency', 'methodIncomplete']);
    const fresh = [row('2026-10', 1, 1)];
    expect(financeWarnings(fresh, financeOverview(fresh, 'month')!, now)).toEqual([]);
  });

  it('reads the hour in the company time zone', () => {
    const t = new Date('2026-11-29T10:00:00Z');
    expect([hourIn('Asia/Dushanbe', t), hourIn('UTC', t), hourIn('No/Zone', t)]).toEqual([15, 10, 10]);
  });

  it('shifts months across years', () => expect([shiftMonth('2026-01', -1), shiftMonth('2026-12', 1)]).toEqual(['2025-12', '2027-01']));
});

describe('recommendations', () => {
  it('names problem, responsible, due date and the computed result', () => {
    const t = { id: 't', title: 'T', status: 'ASSIGNED', weight: 3, deadline: new Date(2026, 10, 25), assignee: 'A B', lastReport: null };
    const free = { ...t, id: 'f', title: 'F', weight: 1, deadline: null, assignee: null };
    const [first, second] = buildRecommendations({ projects: [{ id: 'p', name: 'P', status: 'ACTIVE', deadline: new Date(2027, 0, 1), owner: 'O', tasks: [t, free] }], finance: null, kpis: [] }, now);
    expect(first).toMatchObject({ code: 'overdueTask', responsible: 'A B', expectedProgress: 75, params: { days: 4 } });
    expect(+first.due).toBeGreaterThan(+now);
    expect(second).toMatchObject({ code: 'unassigned', responsible: 'O' });
  });
  it('leaves paused and archived projects alone', () => {
    const p = { id: 'p', name: 'P', deadline: new Date(2020, 0, 1), owner: null, tasks: [] };
    expect(buildRecommendations({ projects: [{ ...p, status: 'ON_HOLD' }, { ...p, status: 'ARCHIVED' }], finance: null, kpis: [] }, now)).toEqual([]);
  });
});

describe('projects and team', () => {
  const late = { status: 'IN_PROGRESS', deadline: new Date(2026, 10, 1) };
  const done = { status: 'COMPLETED', deadline: new Date(2026, 10, 1) };
  const open = { status: 'ASSIGNED', deadline: new Date(2026, 11, 20) };

  it('finds problem and new projects; completed ones are not a problem', () => {
    const base = { name: 'P', progress: 10, deadline: new Date(2026, 11, 30), createdAt: new Date(2026, 10, 28) };
    const p = projectOverview([{ ...base, id: 'a', status: 'ACTIVE', tasks: [late] }, { ...base, id: 'b', status: 'COMPLETED', tasks: [late], createdAt: new Date(2026, 0, 1) }], now);
    expect(p).toMatchObject({ active: 1, fresh: 1, problem: 1 });
    expect(p.cards[0].progress).toBe(0);
  });

  it('ignores tasks that are not due and averages with KPI', () => {
    const t = teamOverview([{ id: '1', name: 'A', department: 'S', tasks: [late, done, open], kpis: [{ planValue: 100, factValue: 90 }] }, { id: '2', name: 'B', department: null, tasks: [open], kpis: [] }], now);
    expect(t).toMatchObject({ total: 4, done: 1, overdue: 1, kpi: 90, score: 70 });
    expect(t.departments.map((d) => [d.name, d.score])).toEqual([['S', 70], [null, null]]);
  });

  it('raises alerts from numbers only', () => {
    const projects = projectOverview([], now);
    const team = teamOverview([], now);
    const loss = financeOverview([row('2026-10', 100, 50), row('2026-11', 50, 80)], 'month');
    const codes = buildAlerts({ projects, team, finance: loss, kpis: [{ name: 'K', employee: 'A', planValue: 100, factValue: 70 }], pendingReports: 1, pendingDecisions: 0 }).map((a) => a.code);
    expect(codes).toEqual(['loss', 'revenueDrop', 'kpiBelow', 'expenseGrowth', 'review']);
    expect(buildAlerts({ projects, team, finance: null, kpis: [], pendingReports: 0, pendingDecisions: 0 }).map((a) => a.code)).toEqual(['addFinance', 'addKpi']);
  });
});
