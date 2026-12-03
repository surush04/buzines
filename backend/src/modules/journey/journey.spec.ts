import { PlanCode } from '@prisma/client';
import { parseLogin } from '../auth/login-id';
import { PERIOD_DAYS, effectivePlan, nextPeriodEnd } from '../billing/plans';
import { numbersIn, proposalProblem, sanitizeFindings, sanitizeProposal } from './proposal';
import { Answers, applicable, nextQuestion, parseAnswer, previousQuestion } from './questions';

const ctx = { hasDocuments: false };
const given = (o: Record<string, unknown>): Answers => new Map(Object.entries(o).map(([k, value]) => [k, { status: 'ANSWERED' as const, text: 'x', value }]));
const keys = (a: Answers, c = ctx) => applicable(a, c).map((x) => x.key);

describe('adaptive questions', () => {
  it('asks about every branch only when there are several', () => {
    expect(keys(given({ 'scale.branches': 1 })).some((k) => /branch\d/.test(k))).toBe(false);
    expect(keys(given({ 'scale.branches': 3 })).filter((k) => /branch\d/.test(k))).toHaveLength(3);
    expect(keys(given({ 'scale.branches': 500 })).filter((k) => /branch\d/.test(k))).toHaveLength(10);
  });
  it('does not ask a single owner about a team', () => {
    expect(keys(given({ 'scale.employees': 1 })).some((k) => k.startsWith('team.'))).toBe(false);
    expect(keys(given({ 'scale.employees': 12 }))).toContain('team.duties');
  });
  it('follows up on no sales department and no CRM', () => {
    expect(keys(given({ 'sales.department': false, 'sales.crm': false }))).toEqual(expect.arrayContaining(['sales.owner', 'sales.crmChoice']));
    expect(keys(given({ 'sales.department': true, 'sales.crm': null }))).not.toContain('sales.owner');
  });
  it('offers to upload an existing structure instead of rebuilding it', () => {
    const a = given({ 'scale.hasOrg': true });
    expect(keys(a)).toContain('scale.orgFile');
    expect(keys(a, { hasDocuments: true })).not.toContain('scale.departments');
  });
  it('resumes at the first open question and can go back', () => {
    const a = given({ 'company.name': null });
    expect(nextQuestion(a, ctx)?.key).toBe('company.industry');
    expect(previousQuestion(a, ctx, 'company.industry')?.key).toBe('company.name');
    expect(previousQuestion(new Map(), ctx, 'company.name')).toBeNull();
  });
});

describe('parseAnswer', () => {
  it.each([
    ['150 000 сомони', 150000],
    ['150.000', 150000],
    ['2,5 млн', 2500000],
    ['50 тысяч', 50000],
    ['один', 1],
    ['нет филиалов', 0],
    ['примерно много', null],
  ])('number %s', (t, n) => expect(parseAnswer('number', t).value).toBe(n));
  it.each([
    ['нет', false],
    ['Нет, не используем', false],
    ['не используем', false],
    ['надорем', false],
    ['Да, есть', true],
    ['ҳа', true],
    ['Bitrix24', null],
    ['неплохая amoCRM', null],
  ])('bool %s', (t, v) => expect(parseAnswer('bool', t).value).toBe(v));
  it('keeps unknown apart from an answer', () => {
    expect(parseAnswer('number', 'не знаю точно')).toEqual({ status: 'UNKNOWN', value: null });
    expect(parseAnswer('number', 'намедонам').status).toBe('UNKNOWN');
  });
});

describe('findings', () => {
  const sources = new Map([['answer:finance.revenue', 'Около 150 000 сомони']]);
  it('keeps a sourced fact', () => {
    expect(sanitizeFindings([{ text: 'Выручка 150000 сомони', kind: 'FACT', confidence: 'HIGH', sources: ['answer:finance.revenue'] }], sources, 't')[0]).toMatchObject({ kind: 'FACT', confidence: 'HIGH' });
  });
  it('downgrades invented numbers and unsourced claims', () => {
    const out = sanitizeFindings(
      [
        { text: 'Выручка 900000 сомони', kind: 'FACT', confidence: 'HIGH', sources: ['answer:finance.revenue'] },
        { text: 'Всё хорошо', kind: 'FACT', confidence: 'HIGH', sources: ['answer:nothing'] },
      ],
      sources,
      't',
    );
    expect(out.map((f) => f.kind)).toEqual(['ASSUMPTION', 'ASSUMPTION']);
    expect(out[1].sources).toEqual([]);
  });
  it('reads grouped numbers', () => expect(numbersIn('150 000 и 12')).toEqual(['150000', '12']));
});

describe('proposal', () => {
  const raw = {
    departments: [{ id: 'd1', name: 'Продажи' }, { id: 'd2', name: 'продажи' }],
    positions: [
      { id: 'a', title: 'Директор', reportsToId: 'b' },
      { id: 'b', title: 'Менеджер', reportsToId: 'a', departmentId: 'zzz' },
    ],
    strategy: { title: 'Рост', months: 999 },
    goals: [{ id: 'g1', title: 'Рост выручки' }],
    plans: [{ id: 'l1', goalId: 'g1', title: 'План' }, { id: 'l2', goalId: 'nope', title: 'Лишний' }],
    projects: [{ id: 'r1', planId: 'l1', title: 'Проект' }, { id: 'r2', planId: 'l2', title: 'Сирота' }],
    kpis: [{ name: 'Выручка', target: 150000 }, { name: 'Прибыль', target: 77777 }],
    tasks: [{ projectId: 'r1', title: 'Первая задача' }, { projectId: 'r2', title: 'Лишняя' }],
  };
  const p = sanitizeProposal(raw, null, 'выручка 150 000');
  it('drops broken references, duplicates and cycles', () => {
    expect(p.departments).toHaveLength(1);
    expect(p.positions.filter((x) => x.reportsToId)).toHaveLength(1);
    expect(p.positions[1].departmentId).toBeNull();
    expect([p.plans.length, p.projects.length, p.tasks.length]).toEqual([1, 1, 1]);
    expect(p.strategy.months).toBe(60);
  });
  it('keeps only targets the owner has named', () => expect(p.kpis.map((k) => k.target)).toEqual([150000, null]));
  it('needs a company name', () => {
    expect(proposalProblem(p)).toBe('NAME_REQUIRED');
    expect(proposalProblem(sanitizeProposal({ ...raw, profile: { name: 'X' } }, null, null))).toBeNull();
  });
  it('survives garbage', () => expect(() => sanitizeProposal({ goals: 'x', kpis: [null, 5] }, null, null)).not.toThrow());
});

describe('login and plans', () => {
  it('tells email and phone apart', () => {
    expect(parseLogin(' A@B.tj ')).toEqual({ email: 'a@b.tj' });
    expect(parseLogin('900123456')).toEqual({ phone: '+992900123456' });
    expect(parseLogin('+992 900 12 34 56')).toEqual({ phone: '+992900123456' });
    expect(parseLogin('hello')).toEqual({});
  });
  it('treats an expired plan as free and extends a live one', () => {
    const now = new Date('2026-12-01');
    expect(effectivePlan({ plan: PlanCode.START, periodEnd: new Date('2026-11-01') }, now)).toBe('FREE');
    expect(effectivePlan({ plan: PlanCode.LEGACY, periodEnd: null }, now)).toBe('LEGACY');
    const end = new Date('2026-12-11');
    expect(+nextPeriodEnd({ plan: PlanCode.START, periodEnd: end }, PlanCode.START, now) - +end).toBe(PERIOD_DAYS * 86400000);
    expect(+nextPeriodEnd({ plan: PlanCode.START, periodEnd: end }, PlanCode.BUSINESS, now) - +now).toBe(PERIOD_DAYS * 86400000);
  });
});
