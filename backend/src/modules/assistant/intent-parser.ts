/** Understands owner requests in Tajik, Russian and English without an LLM. Pure functions only. */

export const WRITE_INTENTS = [
  'CREATE_PROJECT',
  'CREATE_TASK',
  'CREATE_GOAL',
  'CREATE_PLAN',
  'CREATE_STRATEGY',
  'SET_DEADLINE',
  'SET_ASSIGNEE',
] as const;

export const READ_INTENTS = [
  'FIND_PROJECT',
  'PROGRESS',
  'REPORT',
  'VERIFY',
  'BRIEFING',
  'OVERDUE',
  'FINANCE',
  'KPI',
  'TEAM',
  'ANALYSIS',
  'MARKET',
  'DOCUMENTS',
  'HELP',
  'CHAT',
] as const;

export type WriteIntent = (typeof WRITE_INTENTS)[number];
export type ReadIntent = (typeof READ_INTENTS)[number];
export type IntentKind = WriteIntent | ReadIntent;

export interface Intent {
  kind: IntentKind;
  title?: string;
  /** Free-text references; the service resolves them to records of the company. */
  project?: string;
  task?: string;
  employee?: string;
  deadline?: Date;
  target?: number;
  unit?: string;
  steps?: string[];
  /** A goal stated in plain words: the project is drafted from it. */
  goal?: string;
}

export function isWriteIntent(kind: IntentKind): kind is WriteIntent {
  return (WRITE_INTENTS as readonly string[]).includes(kind);
}

const FOLD: Record<string, string> = { ё: 'е', ӯ: 'у', ҳ: 'х', қ: 'к', ғ: 'г', ҷ: 'ч', ӣ: 'и' };

/** Lower case, and Tajik letters folded, because people often type without them. Keeps string length. */
export function fold(text: string): string {
  return text.toLowerCase().replace(/[ёӯҳқғҷӣ]/g, (c) => FOLD[c]);
}

const REPORT = /отчет|гузориш|\breport/;
const CREATE = /созда|добав|поставь|сформир|запиши|нов(ый|ую|ая|ое) (проект|задач|цел|план|стратег)|соз(?!да)|илова|create|\badd\b|\bmake\b|\bnew\b|лоихаи нав|вазифаи нав/;
const PROJECT = /проект|лоиха|\bproject/;
const TASK = /задач|вазифа|\btask/;
const GOAL = /(?<!\p{L})цел[ьиье](?!\p{L})|максад|хадаф|\bgoal/u;
const STRATEGY = /стратеги|\bstrategy/;
const PLAN = /план(?!ир)|накша|\bplan\b/;
const ASSIGN = /назнач|таъин|переназнач|\breassign|\bassign/;
const ASSIGNEE = /ответственн|исполнител|масъул|\bassignee|\bresponsible/;
const CHANGE = /измен|перенес|продли|сдвин|поменя|смени|иваз|дароз|тагйир|\bchange|\bmove|\bextend|\bset\b/;
const DEADLINE = /срок|дедлайн|мухлат|\bdeadline|\bdue date/;

export function parseIntent(text: string, now = new Date()): Intent {
  const s = fold(text);
  const quotes = quoted(text);
  const { date, rest } = parseDeadline(text, now);
  const base = { deadline: date };

  if (CREATE.test(s)) {
    const kind = createdThing(s);
    if (kind) {
      const project = kind === 'CREATE_PROJECT' || kind === 'CREATE_GOAL' || kind === 'CREATE_STRATEGY' ? undefined : projectReference(text, quotes);
      const own = quotes.filter((q) => q !== project);
      return {
        ...base,
        kind,
        project,
        title: kind === 'CREATE_PLAN' ? own[0] : (own[0] ?? extractTitle(rest, project)),
        employee: employeeReference(text),
        ...(kind === 'CREATE_GOAL' ? measure(text) : {}),
        ...(kind === 'CREATE_PLAN' || kind === 'CREATE_PROJECT' ? { steps: listedSteps(text) } : {}),
      };
    }
  }
  if (isGoalStatement(s)) {
    const goal = text.replace(/\s+/g, ' ').trim().slice(0, 300);
    return { ...base, ...measure(text), kind: 'CREATE_PROJECT', title: quotes[0] ?? goalTitle(rest), goal, steps: listedSteps(text) };
  }
  if (CHANGE.test(s) && DEADLINE.test(s)) {
    const isTask = TASK.test(s);
    return { ...base, kind: 'SET_DEADLINE', [isTask ? 'task' : 'project']: quotes[0] ?? rest };
  }
  if (ASSIGN.test(s) || (CHANGE.test(s) && ASSIGNEE.test(s))) {
    return { ...base, kind: 'SET_ASSIGNEE', task: quotes[0] ?? text, employee: employeeReference(text) ?? text };
  }
  if (CHANGE.test(s) && PLAN.test(s)) {
    return { ...base, kind: 'CREATE_PLAN', project: projectReference(text, quotes) ?? text, steps: listedSteps(text) };
  }

  const ref = quotes[0] ?? text;
  if (/брифинг|доброе утро|план на (сегодня|день)|субх ба хайр|накшаи имруз|\bbriefing|\bgood morning/.test(s)) return { kind: 'BRIEFING' };
  if (REPORT.test(s)) return { kind: 'REPORT', project: ref };
  if (/провер\p{L}* (результат|достижен)|достигнут|санчи|натича\p{L}*.*(санч|тафтиш)|\bverify|\bachieved/u.test(s)) return { kind: 'VERIFY', project: ref };
  if (/просроч|дермонда|таъхир|\boverdue|\blate tasks/.test(s)) return { kind: 'OVERDUE' };
  if (/прогресс|статус|пешрафт|как идет|вазъи лоиха|\bprogress|\bstatus/.test(s)) return { kind: 'PROGRESS', project: ref };
  if (/(найди|найти|покажи|ёб|еб|нишон|find|show).*(проект|лоиха|project)/.test(s)) return { kind: 'FIND_PROJECT', project: ref };
  if (/(?<!\p{L})рын(ок|к)|конкурент|бозор|ракиб|\bmarket(?!ing)|\bcompetitor/u.test(s)) return { kind: 'MARKET' };
  if (/документ|договор|инструкци|регламент|хуччат|шартнома|\bdocument|\bcontract|\bpolicy/.test(s)) return { kind: 'DOCUMENTS', title: quotes[0] };
  if (/выручк|прибыл|расход|финанс|марж|даромад|фоида|харочот|молия|\brevenue|\bprofit|\bexpense|\bfinance|\bmargin/.test(s)) return { kind: 'FINANCE' };
  if (/\bkpi|показател|нишондод/.test(s)) return { kind: 'KPI' };
  if (/сотрудник|команд|отдел|корманд|коргар|даста|шуъба|\bteam|\bemployee|\bdepartment/.test(s)) return { kind: 'TEAM' };
  if (/проблем|анализ|рекоменд|совет|улучш|мушкил|тахлил|тавсия|маслихат|\bproblem|\banaly|\brecommend|\badvice|\bimprove/.test(s)) return { kind: 'ANALYSIS' };
  if (/помощь|что ты умеешь|ёрдам|чи кор карда|\bhelp\b/.test(s)) return { kind: 'HELP' };
  return { kind: 'CHAT' };
}

const WISH = /(?<!\p{L})(нам нужно|нам надо|необходимо|нужно|надо|хочу|хотим|хотелось бы|бояд|лозим|мехохам|мехохем|we need to|we want to|i want to|need to)(?!\p{L})/u;
const AIM = /сокра[щшт]|увелич|повыс|подня|сниз|уменьш|сэконом|нарасти|расшир|откры(?!ть чат)|запуст|улучш|(?<!\p{L})кам кун|кам кардан|зиёд|зиед|баланд бардор|кушод|бехтар|\breduce|\bincrease|\bcut\b|\bgrow|\bopen a|\blaunch|\bimprove|\braise|\blower/u;
const SUBJECT = /расход|затрат|выручк|прибыл|продаж|доход|марж|клиент|филиал|магазин|производ|эффективн|качеств|харочот|даромад|фоида|фуруш|муштар|магоза|самаранок|сифат|\bexpense|\bcost|\brevenue|\bprofit|\bsales|\bcustomer|\bbranch|\bshop|\bstore|\befficien|\bquality/;
const QUESTION = /^(как(?!ой)|какие|какой|почему|сколько|что такое|чи хел|чаро|чанд|how|why|what|which)(?!\p{L})/u;

/** "We need to cut expenses by 5% in three months" names a business goal without saying "project". */
export function isGoalStatement(s: string): boolean {
  if (QUESTION.test(s.trim()) || !AIM.test(s) || !SUBJECT.test(s)) return false;
  return WISH.test(s) || s.trim().search(AIM) === 0 || /\d+([.,]\d+)?\s*%/.test(s);
}

export function goalTitle(text: string): string | undefined {
  const t = text
    .split(/[\n.!?]/)[0]
    .replace(/(?<!\p{L})(привет|салом|здравствуйте|hello|hi|нам|нужно|надо|необходимо|хочу|хотим|пожалуйста|лутфан|we need to|we want to|i want to|need to|please|мехо[ҳх]ам|мехо[ҳх]ем|бояд|лозим аст|лозим)(?!\p{L})/giu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.:;—-]+|[\s,.:;—-]+$/g, '');
  return t.length >= 3 ? t[0].toUpperCase() + t.slice(1, 120) : undefined;
}

function createdThing(s: string): WriteIntent | null {
  // "add a task to project X" names a project too, but creates a task.
  if (TASK.test(s) && /(в|во|к|для) проект|ба лоиха|дар лоиха|\b(to|in|for)( the)? project/.test(s)) return 'CREATE_TASK';
  if (PLAN.test(s) && /для проект|барои лоиха|\bfor( the)? project/.test(s)) return 'CREATE_PLAN';
  const found = (
    [
      [PROJECT, 'CREATE_PROJECT'],
      [TASK, 'CREATE_TASK'],
      [GOAL, 'CREATE_GOAL'],
      [PLAN, 'CREATE_PLAN'],
      [STRATEGY, 'CREATE_STRATEGY'],
    ] as [RegExp, WriteIntent][]
  )
    .map(([re, kind]) => ({ kind, at: s.search(re) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at);
  const report = s.search(REPORT);
  // "Prepare a report on the project" creates nothing.
  if (report >= 0 && found.length && report < found[0].at) return null;
  return found[0]?.kind ?? null;
}

export function quoted(text: string): string[] {
  return [...text.matchAll(/[«"“„]([^»"”“]{2,120})[»"”“]/g)].map((m) => m[1].trim()).filter(Boolean);
}

function projectReference(text: string, quotes: string[]): string | undefined {
  const m = /(?:(?:в|во|к|для) проект\p{L}*|(?:ба|дар|барои) ло[ий]\p{L}*|(?:to|in|for)(?: the)? project)\s+[«"“„]?([^»"”“,.;]+)/iu.exec(text);
  if (m) return m[1].trim();
  return quotes.length > 1 ? quotes[quotes.length - 1] : undefined;
}

function employeeReference(text: string): string | undefined {
  const m = /(?:назнач\p{L}*(?: ответственн\p{L}*)?|ответственн\p{L}*|исполнител\p{L}*|масъул\p{L}*|поручи\p{L}*|assign(?:ed)?(?: to)?|assignee|responsible)[\s:—-]+(?:на\s+|для\s+|to\s+)?([\p{L}]{3,}(?:\s+\p{Lu}\p{L}+)?)/iu.exec(text);
  return m?.[1];
}

/** Numbered or bulleted lines, or a colon followed by items separated by semicolons. */
function listedSteps(text: string): string[] | undefined {
  const lines = text
    .split('\n')
    .map((line) => /^\s*(?:\d+[.)]|[-•*])\s+(.{3,200})$/.exec(line)?.[1].trim())
    .filter((x): x is string => !!x);
  if (lines.length) return lines.slice(0, 20);
  const tail = text.includes(':') ? text.slice(text.indexOf(':') + 1).split(';') : [];
  const items = tail.map((x) => x.trim().replace(/[.]$/, '')).filter((x) => x.length > 2);
  return items.length > 1 ? items.slice(0, 20) : undefined;
}

export function measure(text: string): { target?: number; unit?: string } {
  const m = /(\d[\d\s]*(?:[.,]\d+)?)\s*(%|сомон\p{L}*|руб\p{L}*|доллар\p{L}*|\$|шт\p{L}*|клиент\p{L}*|муштар\p{L}*|customers?)/iu.exec(text);
  if (!m) return {};
  const target = Number(m[1].replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(target) ? { target, unit: m[2] } : {};
}

const FILLER =
  /(?<!\p{L})(?:пожалуйста|лутфан|please|созда(?:й|йте|ть)|добав(?:ь|ьте|ить)|постав(?:ь|ьте|ить)|сформируй\p{L}*|запиши\p{L}*|нов(?:ый|ую|ая|ое)|соз(?:ед)?|илова (?:кун(?:ед)?)|create|add|make|new|an?|the|проект\p{L}*|лои[ҳх]а\p{L}*|project|задач\p{L}*|вазифа\p{L}*|task|цел[ьи]|мақсад\p{L}*|максад\p{L}*|[ҳх]адаф\p{L}*|goal|стратеги\p{L}*|strategy|нав)(?!\p{L})/giu;

export function extractTitle(text: string, project?: string): string | undefined {
  let t = text;
  if (project) {
    const at = t.toLowerCase().indexOf(project.toLowerCase());
    if (at >= 0) t = t.slice(0, at) + t.slice(at + project.length);
  }
  t = t
    .split('\n')[0]
    .replace(/(?:(?:в|во|к|для) проект\p{L}*|(?:ба|дар) лои[ҳх]а\p{L}*|(?:to|in|for)(?: the)? project)/giu, ' ')
    .replace(/[,;.]?\s*(?:и\s+)?(?:назнач\p{L}*(?: ответственн\p{L}*)?|ответственн\p{L}*|исполнител\p{L}*|масъул\p{L}*|поручи\p{L}*|assign(?:ed)?(?: to)?|assignee|responsible)[\s:—-]+\p{L}+(?:\s+\p{Lu}\p{L}+)?/giu, ' ')
    .replace(FILLER, ' ')
    .replace(/[«»"“”„]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.:;—-]+|[\s,.:;—-]+$/g, '');
  return t.length >= 3 ? t[0].toUpperCase() + t.slice(1, 160) : undefined;
}

const UNIT_DAYS: [RegExp, number][] = [
  [/^(дн|день|дня|руз|day)/, 1],
  [/^(недел|хафт|week)/, 7],
  [/^(месяц|мох|month)/, 30],
];

/** Finds the deadline and returns the text without it. */
const NUMBER_WORDS: [RegExp, number][] = [
  [/(?<!\p{L})(один|одну|одного|як|one)(?=\s)/gu, 1],
  [/(?<!\p{L})(два|две|двух|ду|two)(?=\s)/gu, 2],
  [/(?<!\p{L})(три|трех|се|three)(?=\s)/gu, 3],
  [/(?<!\p{L})(четыре|четырех|чор|four)(?=\s)/gu, 4],
  [/(?<!\p{L})(пять|пяти|панч|five)(?=\s)/gu, 5],
  [/(?<!\p{L})(шесть|шести|шаш|six)(?=\s)/gu, 6],
  [/(?<!\p{L})(девять|девяти|нух|nine)(?=\s)/gu, 9],
  [/(?<!\p{L})(двенадцать|двенадцати|дувоздах|twelve)(?=\s)/gu, 12],
];

export function parseDeadline(text: string, now = new Date()): { date?: Date; rest: string } {
  // Padded, so that positions in the folded text stay valid in the original.
  const s = NUMBER_WORDS.reduce((t, [re, n]) => t.replace(re, (w) => String(n).padEnd(w.length)), fold(text));
  const cut = (m: RegExpExecArray) => `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
  const endOfDay = (d: Date) => {
    d.setHours(18, 0, 0, 0);
    return d;
  };
  const calendar = (y: number, mo: number, d: number) => {
    const date = new Date(y, mo - 1, d, 18);
    return date.getMonth() === mo - 1 && date.getDate() === d ? date : undefined;
  };

  let m = /(?:до |к |то |by |until )?(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    const date = calendar(+m[1], +m[2], +m[3]);
    if (date) return { date, rest: cut(m) };
  }
  m = /(?:до |к |то |by |until )?(?<!\d)(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?(?!\d)/.exec(s);
  if (m) {
    let date = calendar(m[3] ? +m[3] : now.getFullYear(), +m[2], +m[1]);
    if (date && !m[3] && date < now) date = calendar(now.getFullYear() + 1, +m[2], +m[1]);
    if (date) return { date, rest: cut(m) };
  }
  m = /(?:за |на |через |дар |баъди |баъд аз |in |within )?(\d{1,3})\s*((?:дн|день|дня|руз|day|недел|хафт|week|месяц|мох|month)\p{L}*)/u.exec(s);
  if (m && +m[1] > 0) {
    const unit = UNIT_DAYS.find(([re]) => re.test(m![2]));
    const date = new Date(now);
    date.setDate(date.getDate() + +m[1] * (unit?.[1] ?? 1));
    return { date: endOfDay(date), rest: cut(m) };
  }
  m = /(?:за |на |в |дар |in )?(полгода|ним сол|half a year)/.exec(s) ?? /(?:за |на |в |дар |in )?(?<!\p{L})(квартал|семоха|a quarter)(?!\p{L})/u.exec(s);
  if (m) {
    const date = new Date(now);
    date.setMonth(date.getMonth() + (/кварт|семоха|quarter/.test(m[1]) ? 3 : 6));
    return { date: endOfDay(date), rest: cut(m) };
  }
  m = /(?:в|на|до конца|за) (?:этом|этого|этот) месяц\p{L}*|дар (?:ин|хамин) мох|(?:by the end of )?this month/u.exec(s);
  if (m) return { date: new Date(now.getFullYear(), now.getMonth() + 1, 0, 18), rest: cut(m) };
  m = /(?:до |к |на |то )?(послезавтра|пасфардо)/.exec(s) ?? /(?:до |к |на |то |by )?(завтра|пагох|фардо|tomorrow)/.exec(s);
  if (m) {
    const date = new Date(now);
    date.setDate(date.getDate() + (/послезавтра|пасфардо/.test(m[1]) ? 2 : 1));
    return { date: endOfDay(date), rest: cut(m) };
  }
  return { rest: text };
}

const words = (text: string) => fold(text).match(/[\p{L}\d]{3,}/gu) ?? [];
/** Enough to match the case endings of Russian and Tajik words. */
function similar(a: string, b: string): boolean {
  if (a === b) return true;
  let common = 0;
  while (common < a.length && a[common] === b[common]) common++;
  return common >= Math.max(4, Math.max(a.length, b.length) - 3);
}

/** The record whose name is named in the text; null when nothing or more than one fits equally well. */
export function bestMatch<T>(items: T[], name: (item: T) => string, text: string | undefined): T | null {
  if (!text) return null;
  const needle = fold(text).trim();
  const exact = items.filter((item) => fold(name(item)).trim() === needle);
  if (exact.length === 1) return exact[0];
  const given = words(text);
  const scored = items
    .map((item) => {
      const own = words(name(item));
      const hits = own.filter((w) => given.some((g) => similar(w, g))).length;
      return { item, score: own.length ? hits / own.length : 0, hits };
    })
    .filter((x) => x.hits > 0 && x.score >= 0.5)
    .sort((a, b) => b.score - a.score || b.hits - a.hits);
  if (!scored.length) return null;
  const [first, second] = scored;
  return second && second.score === first.score && second.hits === first.hits ? null : first.item;
}

/** Turns untrusted LLM JSON into an Intent; unknown kinds become plain chat. */
export function sanitizeIntent(raw: unknown, now = new Date()): Intent {
  const r = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown, max = 160) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const kinds: readonly string[] = [...WRITE_INTENTS, ...READ_INTENTS];
  const kind = (typeof r.kind === 'string' && kinds.includes(r.kind) ? r.kind : 'CHAT') as IntentKind;
  const deadline = str(r.deadline) ? new Date(String(r.deadline)) : undefined;
  const valid = deadline && !Number.isNaN(+deadline) && deadline.getFullYear() - now.getFullYear() <= 10;
  return {
    kind,
    title: str(r.title),
    project: str(r.project),
    task: str(r.task),
    employee: str(r.employee),
    deadline: valid ? deadline : undefined,
    goal: str(r.goal, 300),
    target: typeof r.target === 'number' && Number.isFinite(r.target) ? r.target : undefined,
    unit: str(r.unit, 20),
    steps: Array.isArray(r.steps) ? r.steps.map((x) => str(x, 200)).filter((x): x is string => !!x).slice(0, 20) : undefined,
  };
}
