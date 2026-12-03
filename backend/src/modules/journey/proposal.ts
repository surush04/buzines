export interface Finding {
  text: string;
  kind: 'FACT' | 'ASSUMPTION';
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  sources: string[];
  obtainedAt: string;
}

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface Proposal {
  profile: { name: string; industry: string; description: string; products: string; geography: string; directions: string; audience: string };
  departments: { id: string; name: string; description: string }[];
  positions: { id: string; title: string; departmentId: string | null; reportsToId: string | null; isHead: boolean; responsibilities: string }[];
  strategy: { title: string; direction: string; desiredResult: string; months: number };
  goals: { id: string; title: string; description: string; expectedResult: string; priority: Priority; months: number }[];
  plans: { id: string; goalId: string; title: string; stages: string[]; resources: string; responsibleId: string | null; months: number }[];
  projects: { id: string; planId: string; title: string; description: string; expectedResult: string; months: number }[];
  kpis: { id: string; scope: 'COMPANY' | 'DEPARTMENT' | 'POSITION'; refId: string | null; goalId: string | null; name: string; unit: string; target: number | null }[];
  tasks: { id: string; projectId: string; title: string; responsibleId: string | null; days: number }[];
  recommendations: string[];
  missing: string[];
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Obj) : {});
const str = (x: unknown, max = 500) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
const num = (x: unknown, min: number, max: number, fallback: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : fallback;
const list = (x: unknown, max: number): Obj[] => (Array.isArray(x) ? x.slice(0, max).map(obj) : []);
const strings = (x: unknown, max: number, len = 500) => (Array.isArray(x) ? x.map((v) => str(v, len)).filter(Boolean).slice(0, max) : []);

/** Digits of every number with two or more figures: "150 000" → "150000". */
export function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:[  .,]\d{3})*(?:[.,]\d+)?/gu) ?? []).map((n) => n.replace(/\D/g, '')).filter((n) => n.length > 1);
}

/** Every claim carries its sources; a claim without a real source is not a fact. */
export function sanitizeFindings(raw: unknown, sources: Map<string, string>, obtainedAt: string): Finding[] {
  return list(raw, 12).flatMap((f) => {
    const text = str(f.text, 800);
    if (!text) return [];
    const own = strings(f.sources, 10, 120).filter((s) => sources.has(s));
    const known = new Set(own.flatMap((s) => numbersIn(sources.get(s) ?? '')));
    const isFact = f.kind === 'FACT' && own.length > 0 && numbersIn(text).every((n) => known.has(n));
    const confidence = f.confidence === 'HIGH' || f.confidence === 'MEDIUM' ? f.confidence : 'LOW';
    return [{ text, kind: isFact ? ('FACT' as const) : ('ASSUMPTION' as const), confidence: isFact ? confidence : confidence === 'HIGH' ? ('MEDIUM' as const) : confidence, sources: own, obtainedAt }];
  });
}

/**
 * Cleans a proposal from the AI or from the owner's editor: limits sizes and drops broken references.
 * `knownText` limits KPI targets to numbers the owner has named; null trusts the caller (the owner).
 */
export function sanitizeProposal(raw: unknown, profile: Proposal['profile'] | null, knownText: string | null): Proposal {
  const p = obj(raw);
  const known = knownText === null ? null : new Set((knownText.match(/\d+(?:[  .,]\d{3})*(?:[.,]\d+)?/gu) ?? []).map((n) => n.replace(/\D/g, '')));
  const ids = new Set<string>();
  const id = (x: unknown, prefix: string, i: number) => {
    let v = str(x, 40) || `${prefix}${i + 1}`;
    while (ids.has(v)) v += '_';
    ids.add(v);
    return v;
  };
  const prio = (x: unknown): Priority => (x === 'LOW' || x === 'HIGH' || x === 'CRITICAL' ? x : 'MEDIUM');

  const rawProfile = obj(p.profile);
  const own = (k: keyof Proposal['profile'], max = 2000) => profile?.[k] || str(rawProfile[k], max);

  const seen = new Set<string>();
  const departments = list(p.departments, 20)
    .map((d, i) => ({ id: id(d.id, 'd', i), name: str(d.name, 120), description: str(d.description) }))
    .filter((d) => d.name && !seen.has(d.name.toLowerCase()) && seen.add(d.name.toLowerCase()));
  const dep = new Set(departments.map((d) => d.id));

  const drafts = list(p.positions, 60)
    .map((x, i) => ({
      id: id(x.id, 'p', i),
      title: str(x.title, 120),
      departmentId: dep.has(str(x.departmentId, 40)) ? str(x.departmentId, 40) : null,
      reportsToId: str(x.reportsToId, 40) || null,
      isHead: x.isHead === true,
      responsibilities: str(x.responsibilities, 1000),
    }))
    .filter((x) => x.title);
  const byId = new Map(drafts.map((x) => [x.id, x]));
  for (const x of drafts) {
    // Reporting lines must form a tree.
    const path = new Set([x.id]);
    let up = x.reportsToId;
    while (up) {
      const boss = byId.get(up);
      if (!boss || path.has(up)) {
        x.reportsToId = null;
        break;
      }
      path.add(up);
      up = boss.reportsToId;
    }
  }
  const pos = (x: unknown) => (byId.has(str(x, 40)) ? str(x, 40) : null);

  const s = obj(p.strategy);
  const strategy = { title: str(s.title, 200), direction: str(s.direction), desiredResult: str(s.desiredResult, 2000), months: num(s.months, 1, 60, 12) };

  const goals = list(p.goals, 10)
    .map((g, i) => ({ id: id(g.id, 'g', i), title: str(g.title, 200), description: str(g.description, 2000), expectedResult: str(g.expectedResult, 1000), priority: prio(g.priority), months: num(g.months, 1, 60, 12) }))
    .filter((g) => g.title.length >= 3);
  const goalIds = new Set(goals.map((g) => g.id));

  const plans = list(p.plans, 20)
    .map((x, i) => ({ id: id(x.id, 'l', i), goalId: str(x.goalId, 40), title: str(x.title, 200), stages: strings(x.stages, 12, 300), resources: str(x.resources, 1000), responsibleId: pos(x.responsibleId), months: num(x.months, 1, 60, 6) }))
    .filter((x) => x.title.length >= 3 && goalIds.has(x.goalId));
  const planIds = new Set(plans.map((x) => x.id));

  const projects = list(p.projects, 30)
    .map((x, i) => ({ id: id(x.id, 'r', i), planId: str(x.planId, 40), title: str(x.title, 200), description: str(x.description, 2000), expectedResult: str(x.expectedResult, 1000), months: num(x.months, 1, 60, 3) }))
    .filter((x) => x.title.length >= 3 && planIds.has(x.planId));
  const projectIds = new Set(projects.map((x) => x.id));

  const kpis = list(p.kpis, 40).flatMap((k, i) => {
    const name = str(k.name, 200);
    const ref = str(k.refId, 40);
    const scope = k.scope === 'DEPARTMENT' && dep.has(ref) ? 'DEPARTMENT' : k.scope === 'POSITION' && byId.has(ref) ? 'POSITION' : 'COMPANY';
    const target = typeof k.target === 'number' && Number.isFinite(k.target) ? k.target : null;
    const allowed = target !== null && (known === null || known.has(String(target).replace(/\D/g, '')));
    return name
      ? [{ id: id(k.id, 'k', i), scope: scope as 'COMPANY' | 'DEPARTMENT' | 'POSITION', refId: scope === 'COMPANY' ? null : ref, goalId: goalIds.has(str(k.goalId, 40)) ? str(k.goalId, 40) : null, name, unit: str(k.unit, 20), target: allowed ? target : null }]
      : [];
  });

  const tasks = list(p.tasks, 40)
    .map((t, i) => ({ id: id(t.id, 't', i), projectId: str(t.projectId, 40), title: str(t.title, 200), responsibleId: pos(t.responsibleId), days: num(t.days, 1, 365, 14) }))
    .filter((t) => t.title.length >= 3 && projectIds.has(t.projectId));

  return {
    profile: { name: own('name', 200), industry: own('industry', 200), description: own('description'), products: own('products'), geography: own('geography'), directions: own('directions'), audience: own('audience') },
    departments,
    positions: drafts,
    strategy,
    goals,
    plans,
    projects,
    kpis,
    tasks,
    recommendations: strings(p.recommendations, 15),
    missing: strings(p.missing, 30, 300),
  };
}

/** What is missing for the proposal to become a company. */
export function proposalProblem(p: Proposal): string | null {
  if (!p.profile.name) return 'NAME_REQUIRED';
  if (p.strategy.title.length < 3) return 'STRATEGY_REQUIRED';
  if (!p.goals.length) return 'GOAL_REQUIRED';
  return null;
}
