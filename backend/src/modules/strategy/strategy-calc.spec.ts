import { AnalysisInput, analyse, elapsed, isBehind, kpiAttainment, makesCycle, measureGoal, projectImpact, rescale, strategyImpact, weightedMean } from './strategy-calc';

const d = (m: number, day = 1) => new Date(2026, m - 1, day);
const now = d(7);

describe('measureGoal', () => {
  const goal = { metric: 'REVENUE' as const, unit: '%', startValue: 100, targetValue: 25, currentValue: null };
  it('turns a percentage goal into money and keeps fact and progress apart', () => {
    expect(measureGoal(goal, 119.5, null)).toEqual({ start: 100, target: 125, current: 119.5, progress: 78, source: 'finance' });
  });
  it('understands that expenses must fall', () => {
    const g = { ...goal, metric: 'EXPENSES' as const, targetValue: 10 };
    expect(measureGoal(g, 94, null)).toMatchObject({ target: 90, progress: 60 });
    expect(measureGoal(g, 120, null).progress).toBe(0);
  });
  it('raises a loss towards profit', () => {
    expect(measureGoal({ ...goal, metric: 'PROFIT', startValue: -100, targetValue: 50 }, -75, null)).toMatchObject({ target: -50, progress: 50 });
  });
  it('does not guess without a source', () => {
    expect(measureGoal(goal, null, 80)).toMatchObject({ progress: null, source: null });
    expect(measureGoal({ ...goal, startValue: null }, 100, null).progress).toBeNull();
    expect(measureGoal({ ...goal, metric: 'MANUAL', unit: 'шт' }, null, 40)).toMatchObject({ progress: 40, source: 'projects' });
    expect(measureGoal({ ...goal, metric: 'MANUAL', startValue: 10, targetValue: 20, currentValue: 15 }, null, 99)).toMatchObject({ progress: 50, source: 'manual' });
  });
});

describe('weights and time', () => {
  it('weighs goals and skips unknown ones', () => {
    expect(weightedMean([{ value: 100, weight: 1 }, { value: 0, weight: 3 }, { value: null, weight: 9 }])).toBe(25);
    expect(weightedMean([{ value: null, weight: 1 }])).toBeNull();
  });
  it('measures lag', () => {
    expect(Math.round(elapsed(d(1), d(12, 31), now))).toBe(50);
    expect(isBehind(30, d(1), d(12, 31), now)).toBe(true);
    expect(isBehind(45, d(1), d(12, 31), now)).toBe(false);
    expect(isBehind(null, d(1), d(12, 31), now)).toBe(false);
  });
  it('averages KPI attainment', () => expect([kpiAttainment([{ plan: 100, fact: 50 }, { plan: 10, fact: 99 }, { plan: null, fact: 1 }]), kpiAttainment([])]).toEqual([75, null]));
});

describe('impact', () => {
  const project = { id: 'a', name: 'A', startDate: d(1), deadline: d(6), dependsOnId: null, tasks: [{ title: 'T', deadline: d(5), status: 'ASSIGNED' }, { title: 'D', deadline: d(5), status: 'COMPLETED' }] };
  const next = { ...project, id: 'b', name: 'B', startDate: d(6, 10), deadline: d(9), dependsOnId: 'a', tasks: [] };
  it('finds tasks, the plan and dependent projects', () => {
    expect(projectImpact(project, d(1), d(4), { title: 'P', startDate: d(2), endDate: d(8) }, [next])).toEqual([{ code: 'taskOutside', name: 'T' }, { code: 'planOutside', name: 'P' }]);
    expect(projectImpact(project, d(1), d(7), null, [next])).toEqual([{ code: 'dependent', name: 'B' }]);
    expect(projectImpact(next, d(5), d(9), null, [project])).toEqual([{ code: 'dependency', name: 'A' }]);
  });
  it('checks a strategy period', () => {
    expect(strategyImpact(d(2), d(5), [{ title: 'G', deadline: d(6) }], [{ title: 'P', startDate: d(2), endDate: d(4) }], [project]).map((i) => i.code)).toEqual(['goalOutside', 'projectOutside']);
  });
  it('detects dependency cycles', () => {
    const list = [{ id: 'a', dependsOnId: null }, { id: 'b', dependsOnId: 'a' }];
    expect([makesCycle('a', 'b', list), makesCycle('b', 'a', list), makesCycle('a', 'a', list)]).toEqual([true, false, true]);
  });
  it('rescales dates', () => expect(rescale(d(1, 16), d(1, 1), d(1, 31), d(2, 1), d(2, 21)).getDate()).toBe(11));
});

describe('analyse', () => {
  const base: AnalysisInput = {
    strategy: { id: 's', title: 'S', startDate: d(1), endDate: d(12, 31), owner: 'O', progress: 20 },
    goals: [], plans: [], projects: [], kpis: [], budget: { plan: null, fact: null, currency: null }, overloaded: [],
  };
  const codes = (x: Partial<AnalysisInput>) => analyse({ ...base, ...x }, now).map((f) => f.code);
  it('reports lag and missing goals', () => expect(codes({})).toEqual(['noGoals', 'strategyBehind']));
  it('reports goals, projects, KPI and budget with evidence', () => {
    const list = analyse({
      ...base,
      strategy: { ...base.strategy, progress: 60 },
      goals: [{ id: 'g', title: 'G', deadline: d(12, 31), owner: 'A', metric: 'REVENUE', planCount: 1, measure: { start: null, target: null, current: null, progress: null, source: null } }],
      projects: [{ id: 'p', name: 'P', startDate: d(1), deadline: d(6), owner: 'B', progress: 50, closed: false, tasks: [{ id: 't', title: 'T', status: 'ASSIGNED', overdue: true, assignee: 'C' }] }],
      kpis: [{ id: 'k', name: 'K', employee: 'E', plan: 100, fact: 80 }],
      budget: { plan: 100, fact: 104, currency: 'TJS' },
    }, now);
    expect(list.map((f) => f.code)).toEqual(['projectLate', 'tasksOverdue', 'kpiBelow', 'goalNoFinance', 'budgetOver', 'strategyOnTrack']);
    expect(list.find((f) => f.code === 'tasksOverdue')).toMatchObject({ responsible: 'C', link: { kind: 'project', id: 'p' } });
    expect(list.find((f) => f.code === 'budgetOver')!.params.percent).toBe(4);
  });
  it('ignores closed projects', () => {
    const p = { id: 'p', name: 'P', startDate: d(1), deadline: d(2), owner: null, progress: 100, closed: true, tasks: [] };
    expect(codes({ projects: [p] })).not.toContain('projectLate');
  });
});
