export type Lang = 'ru' | 'tg' | 'en';
export type Block = 'company' | 'scale' | 'team' | 'finance' | 'sales' | 'processes' | 'goals';
export type AnswerStatus = 'ANSWERED' | 'SKIPPED' | 'UNKNOWN' | 'NEEDS_CONFIRMATION';

export interface Answer {
  status: AnswerStatus;
  text: string | null;
  value: unknown;
}
export type Answers = Map<string, Answer>;

export interface Question {
  key: string;
  block: Block;
  kind: 'text' | 'number' | 'bool';
  text: Record<Lang, string>;
  when?: (a: Answers, ctx: Context) => boolean;
}

export interface Context {
  /** The owner attached at least one document to the diagnostics. */
  hasDocuments: boolean;
}

export const BLOCKS: Block[] = ['company', 'scale', 'team', 'finance', 'sales', 'processes', 'goals'];
export const MAX_BRANCH_QUESTIONS = 10;

const val = (a: Answers, key: string) => a.get(key)?.value;
/** Only a certain answer may hide a question. */
const isNo = (a: Answers, key: string) => val(a, key) === false;
const isYes = (a: Answers, key: string) => val(a, key) === true;
const atMost = (a: Answers, key: string, n: number) => {
  const v = val(a, key);
  return typeof v === 'number' && v <= n;
};
const hasTeam = (a: Answers) => !atMost(a, 'scale.employees', 1);

const q = (key: string, ru: string, tg: string, en: string, when?: Question['when'], kind: Question['kind'] = 'text'): Question => ({
  key,
  block: key.split('.')[0] as Block,
  kind,
  text: { ru, tg, en },
  when,
});

const CATALOG: Question[] = [
  q('company.name', 'Как называется ваша компания?', 'Номи ширкати шумо чист?', 'What is your company called?'),
  q('company.industry', 'В какой сфере работает бизнес?', 'Бизнеси шумо дар кадом соҳа кор мекунад?', 'What industry is the business in?'),
  q('company.activity', 'Чем именно занимается компания?', 'Ширкат маҳз бо чӣ машғул аст?', 'What exactly does the company do?'),
  q('company.products', 'Какие товары или услуги вы предлагаете?', 'Шумо кадом мол ё хизматрасониро пешниҳод мекунед?', 'What products or services do you offer?'),
  q('company.geography', 'В каком городе и стране работает компания?', 'Ширкат дар кадом шаҳр ва кишвар кор мекунад?', 'In which city and country does the company operate?'),
  q('company.age', 'Сколько лет существует бизнес?', 'Бизнес чанд сол вуҷуд дорад?', 'How old is the business?', undefined, 'number'),
  q('company.audience', 'Кто ваши основные клиенты?', 'Мизоҷони асосии шумо кистанд?', 'Who are your main customers?'),

  q('scale.employees', 'Сколько сотрудников работает в компании?', 'Дар ширкат чанд корманд кор мекунад?', 'How many employees does the company have?', undefined, 'number'),
  q('scale.branches', 'Сколько у вас филиалов или торговых точек?', 'Шумо чанд филиал ё нуқтаи савдо доред?', 'How many branches or outlets do you have?', undefined, 'number'),
  q('scale.directions', 'Есть ли несколько бизнес-направлений? Если да, назовите их.', 'Оё якчанд самти бизнес доред? Агар ҳа, онҳоро номбар кунед.', 'Do you have several business lines? If so, name them.'),
  q('scale.hasOrg', 'Есть ли у вас готовая организационная структура?', 'Оё сохтори ташкилии тайёр доред?', 'Do you already have an organizational chart?', hasTeam, 'bool'),
  q('scale.orgFile', 'Отлично, создавать её заново не нужно. Прикрепите файл со структурой кнопкой «скрепка» и напишите «готово» — или опишите её словами.', 'Олӣ, аз нав сохтан лозим нест. Файли сохторро бо тугмаи «скрепка» замима карда, «тайёр» нависед — ё онро бо сухан тавсиф кунед.', 'Great, no need to create it again. Attach the file with the paperclip and write “done” — or describe the chart in words.', (a) => hasTeam(a) && isYes(a, 'scale.hasOrg')),
  q('scale.departments', 'Какие отделы существуют?', 'Кадом шуъбаҳо вуҷуд доранд?', 'Which departments exist?', (a, c) => hasTeam(a) && !(isYes(a, 'scale.hasOrg') && c.hasDocuments)),
  q('scale.manager', 'Кто управляет компанией?', 'Ширкатро кӣ идора мекунад?', 'Who runs the company?'),
  q('scale.ceo', 'Есть ли генеральный директор?', 'Оё директори генералӣ ҳаст?', 'Is there a CEO?', hasTeam, 'bool'),
  q('scale.heads', 'Кто руководит отдельными подразделениями?', 'Кӣ ба шуъбаҳои алоҳида роҳбарӣ мекунад?', 'Who heads the individual departments?', (a, c) => hasTeam(a) && !isNo(a, 'scale.departments') && !(isYes(a, 'scale.hasOrg') && c.hasDocuments)),

  q('team.duties', 'Как сейчас распределены обязанности?', 'Ҳоло вазифаҳо чӣ тавр тақсим шудаанд?', 'How are responsibilities divided now?', hasTeam),
  q('team.reporting', 'Кто кому подчиняется?', 'Кӣ ба кӣ итоат мекунад?', 'Who reports to whom?', (a, c) => hasTeam(a) && !(isYes(a, 'scale.hasOrg') && c.hasDocuments)),
  q('team.tasks', 'Какие задачи выполняют сотрудники?', 'Кормандон кадом вазифаҳоро иҷро мекунанд?', 'What tasks do employees perform?', hasTeam),
  q('team.control', 'Как контролируется работа команды?', 'Кори даста чӣ тавр назорат мешавад?', 'How is the team’s work controlled?', hasTeam),
  q('team.metrics', 'Как измеряется эффективность сотрудников?', 'Самаранокии кормандон чӣ тавр чен мешавад?', 'How is employee performance measured?', hasTeam),
  q('team.problems', 'Какие проблемы возникают в управлении персоналом?', 'Дар идораи кормандон кадом мушкилот пайдо мешаванд?', 'What problems arise in managing people?', hasTeam),

  q('finance.revenue', 'Какова среднемесячная выручка? Если точной цифры нет, вопрос можно пропустить.', 'Даромади миёнаи моҳона чанд аст? Агар рақами дақиқ набошад, саволро гузаронидан мумкин.', 'What is the average monthly revenue? You can skip this if you have no exact figure.', undefined, 'number'),
  q('finance.profit', 'Какова среднемесячная прибыль?', 'Фоидаи миёнаи моҳона чанд аст?', 'What is the average monthly profit?', undefined, 'number'),
  q('finance.expenses', 'Какие основные расходы?', 'Хароҷоти асосӣ кадоманд?', 'What are the main expenses?'),
  q('finance.plan', 'Есть ли финансовый план?', 'Оё нақшаи молиявӣ ҳаст?', 'Is there a financial plan?', undefined, 'bool'),
  q('finance.accounting', 'Как ведётся финансовый учёт?', 'Ҳисоботи молиявӣ чӣ тавр бурда мешавад?', 'How is financial accounting done?'),
  q('finance.systems', 'В каких системах хранятся финансовые данные?', 'Маълумоти молиявӣ дар кадом системаҳо нигоҳ дошта мешавад?', 'In which systems is financial data kept?', (a) => !isNo(a, 'finance.accounting')),

  q('sales.channels', 'Через какие каналы приходят клиенты?', 'Мизоҷон тавассути кадом каналҳо меоянд?', 'Through which channels do customers come?'),
  q('sales.department', 'Есть ли отдел продаж?', 'Оё шуъбаи фурӯш ҳаст?', 'Is there a sales department?', hasTeam, 'bool'),
  q('sales.owner', 'Кто тогда отвечает за продажи?', 'Пас барои фурӯш кӣ масъул аст?', 'Who is responsible for sales then?', (a) => hasTeam(a) && isNo(a, 'sales.department')),
  q('sales.crm', 'Какая CRM используется?', 'Кадом CRM истифода мешавад?', 'Which CRM do you use?', undefined, 'bool'),
  q('sales.crmChoice', 'CRM пока нет — я это зафиксировал. Варианты: (1) вести клиентов прямо в CEO AI, (2) подключить внешнюю CRM, (3) начать с таблицы. Что вам ближе?', 'CRM ҳоло нест — инро қайд кардам. Вариантҳо: (1) мизоҷонро дар худи CEO AI бурдан, (2) CRM-и берунаро пайваст кардан, (3) аз ҷадвал оғоз кардан. Кадомаш мувофиқ аст?', 'No CRM yet — noted. Options: (1) keep customers in CEO AI, (2) connect an external CRM, (3) start with a spreadsheet. Which suits you?', (a) => isNo(a, 'sales.crm')),
  q('sales.control', 'Как контролируются продажи?', 'Фурӯш чӣ тавр назорат мешавад?', 'How are sales controlled?'),
  q('sales.volume', 'Какой средний объём продаж?', 'Ҳаҷми миёнаи фурӯш чанд аст?', 'What is the average sales volume?', undefined, 'number'),
  q('sales.problems', 'Какие основные проблемы в маркетинге и продажах?', 'Мушкилоти асосӣ дар маркетинг ва фурӯш кадоманд?', 'What are the main problems in marketing and sales?'),

  q('processes.daily', 'Какие процессы повторяются ежедневно?', 'Кадом равандҳо ҳар рӯз такрор мешаванд?', 'Which processes repeat daily?'),
  q('processes.manual', 'Какие процессы выполняются вручную?', 'Кадом равандҳо дастӣ иҷро мешаванд?', 'Which processes are done manually?'),
  q('processes.errors', 'Где чаще всего возникают ошибки?', 'Хатогиҳо бештар дар куҷо пайдо мешаванд?', 'Where do errors occur most often?'),
  q('processes.owner', 'Какие процессы требуют вашего постоянного контроля?', 'Кадом равандҳо назорати доимии шуморо талаб мекунанд?', 'Which processes need your constant control?'),
  q('processes.automate', 'Какие задачи можно автоматизировать?', 'Кадом вазифаҳоро автоматӣ кардан мумкин?', 'Which tasks could be automated?', (a) => !isNo(a, 'processes.manual')),

  q('goals.main', 'Какую главную цель вы хотите достичь?', 'Шумо мехоҳед ба кадом ҳадафи асосӣ расед?', 'What is the main goal you want to reach?'),
  q('goals.growth', 'Какой рост бизнеса планируете?', 'Чӣ гуна рушди бизнесро ба нақша гирифтаед?', 'What business growth do you plan?'),
  q('goals.obstacles', 'Что сейчас больше всего мешает развитию?', 'Ҳоло чӣ бештар ба рушд халал мерасонад?', 'What hinders growth the most right now?'),
  q('goals.delegate', 'Что вы хотите делегировать искусственному интеллекту?', 'Шумо чиро ба зеҳни сунъӣ супоридан мехоҳед?', 'What do you want to delegate to AI?'),
  q('goals.result', 'Какой результат хотите получить за 6–12 месяцев?', 'Дар 6–12 моҳ кадом натиҷаро гирифтан мехоҳед?', 'What result do you want in 6–12 months?'),
];

/** The questions that make sense for this business, in order. */
export function applicable(a: Answers, ctx: Context): Question[] {
  return CATALOG.flatMap((item) => {
    const own = !item.when || item.when(a, ctx) ? [item] : [];
    return item.key === 'scale.branches' ? [...own, ...branchQuestions(a)] : own;
  });
}

function branchQuestions(a: Answers): Question[] {
  const n = val(a, 'scale.branches');
  if (typeof n !== 'number' || n < 2) return [];
  return Array.from({ length: Math.min(Math.floor(n), MAX_BRANCH_QUESTIONS) }, (_, i) =>
    q(
      `scale.branch${i + 1}`,
      `Расскажите о филиале №${i + 1}: где он находится, кто им руководит, сколько там сотрудников и какие отделы?`,
      `Дар бораи филиали №${i + 1} нақл кунед: дар куҷост, кӣ роҳбарӣ мекунад, чанд корманд ва кадом шуъбаҳо дорад?`,
      `Tell me about branch #${i + 1}: where it is, who runs it, how many employees and which departments it has.`,
    ),
  );
}

export function nextQuestion(a: Answers, ctx: Context): Question | null {
  return applicable(a, ctx).find((item) => !a.has(item.key)) ?? null;
}

export function previousQuestion(a: Answers, ctx: Context, current: string | null): Question | null {
  const list = applicable(a, ctx);
  const at = current ? list.findIndex((item) => item.key === current) : list.length;
  for (let i = (at < 0 ? list.length : at) - 1; i >= 0; i--) if (a.has(list[i].key)) return list[i];
  return null;
}

export function blockProgress(a: Answers, ctx: Context) {
  const list = applicable(a, ctx);
  return BLOCKS.map((block) => {
    const own = list.filter((item) => item.block === block);
    return { block, total: own.length, done: own.filter((item) => a.has(item.key)).length };
  });
}

// ─── Understanding answers ───────────────────────────────────────────────────

const END = '(?=$|[\\s,.!;:—-])';
const NO = new RegExp(`^(нет|нету|не|no|none|nope|нест|надорем|надорам|не ва|отсутствует|отсутствуют|никак\\S*|никто|ни одного|ҳеҷ)${END}`, 'iu');
const YES = new RegExp(`^(да|есть|имеется|конечно|yes|yep|ҳа|бале|ҳаст|дорем|дорам)${END}`, 'iu');
const UNKNOWN = /^(я\s+)?(точно\s+)?(не знаю|незнаю|затрудняюсь|не уверен|не помню|нет (точных )?данных|don'?t know|i don'?t know|not sure|no idea|no data|намедонам|аниқ намедонам|дақиқ намедонам)/iu;
const WORDS: [RegExp, number][] = [
  [/^(ни одного|ни одной|нет|нету|без|нест|надорем|none|no|zero|ҳеҷ)/iu, 0],
  [/^(один|одна|одно|только я|я один|я одна|як|one|just me|only me|танҳо ман)/iu, 1],
  [/^(два|две|двое|ду|two)/iu, 2],
  [/^(три|трое|се|three)/iu, 3],
  [/^(четыре|чор|four)/iu, 4],
  [/^(пять|панҷ|five)/iu, 5],
];

export function parseAnswer(kind: Question['kind'], text: string): { status: 'ANSWERED' | 'UNKNOWN'; value: number | boolean | null } {
  const t = text.trim();
  if (t.length < 80 && UNKNOWN.test(t)) return { status: 'UNKNOWN', value: null };
  if (kind === 'number') return { status: 'ANSWERED', value: parseNumber(t) };
  // "Не успеваем ничего" is a statement; only yes/no questions and short refusals count as "no".
  if (kind === 'bool') return { status: 'ANSWERED', value: NO.test(t) ? false : YES.test(t) ? true : null };
  return { status: 'ANSWERED', value: t.length < 40 && /^(нет|нету|no|none|нест|надорем|ҳеҷ)(\s\S+)?[.!]?$/iu.test(t) ? false : null };
}

function parseNumber(t: string): number | null {
  const m = /\d+(?:[  .,]\d{3})*(?:[.,]\d+)?/u.exec(t);
  if (m) {
    let raw = m[0].replace(/[  ]/g, '').replace(/[.,](?=\d{3}(?:\D|$))/g, '');
    raw = raw.replace(',', '.');
    const n = Number(raw);
    const tail = t.slice(m.index + m[0].length).trimStart().toLowerCase();
    const scale = /^(тыс|ҳазор|thousand|k(?![a-zа-я]))/u.test(tail) ? 1e3 : /^(млн|миллион|million|m(?![a-zа-я]))/u.test(tail) ? 1e6 : 1;
    return Number.isFinite(n) ? n * scale : null;
  }
  return WORDS.find(([re]) => re.test(t))?.[1] ?? null;
}
