import { AppLang } from '../../infrastructure/ai/business-context.service';

type Texts = Record<string, [tg: string, ru: string, en: string]>;

/** Replies of the assistant that need no LLM. {name} marks a parameter. */
const TEXTS: Texts = {
  help: [
    'Ман метавонам: лоиҳа, вазифа, ҳадаф ва нақша созам; мӯҳлат ва масъулро иваз кунам; пешрафт, гузориш, молия, KPI ва дастаро нишон диҳам. Масалан: «Лоиҳаи нав соз: Кушодани филиал, дар 2 моҳ».',
    'Я могу: создать проект, задачу, цель и план; изменить срок и ответственного; показать прогресс, отчёт, финансы, KPI и команду. Например: «Создай проект «Открытие филиала» за 2 месяца».',
    'I can create a project, task, goal or plan, change a deadline or assignee, and show progress, reports, finance, KPIs and the team. Example: “Create a project "Open a branch" in 2 months”.',
  ],
  chatNoLlm: [
    'Ман ин дархостро нафаҳмидам. Барои сӯҳбати озод калиди AI (GROQ_API_KEY ё OPENAI_API_KEY) лозим аст. {help}',
    'Я не понял запрос. Для свободного диалога нужен ключ AI (GROQ_API_KEY или OPENAI_API_KEY). {help}',
    'I did not understand the request. Free conversation needs an AI key (GROQ_API_KEY or OPENAI_API_KEY). {help}',
  ],
  llmFailed: ['Хизмати AI ҷавоб надод, бинобар ин бо қоидаҳои оддӣ кор мекунам.', 'Сервис AI не ответил, поэтому работаю по простым правилам.', 'The AI service did not respond, so I am using simple rules.'],
  marketNoLlm: [
    'Таҳқиқи бозор манбаъҳои беруна ва калиди AI талаб мекунад, ки ҳоло пайваст нестанд.',
    'Исследование рынка требует внешних источников и ключа AI, сейчас они не подключены.',
    'Market research needs external sources and an AI key, which are not connected.',
  ],
  confirm: ['Инро иҷро кунам?', 'Выполнить это?', 'Shall I do this?'],
  needTitle: ['Номро нависед, масалан бо нохунак: «Ном».', 'Укажите название, например в кавычках: «Название».', 'Give a name, for example in quotes: "Name".'],
  needProject: ['Кадом лоиҳа? Номи онро дар нохунак нависед. Лоиҳаҳо: {list}', 'Какой проект? Напишите его название в кавычках. Проекты: {list}', 'Which project? Write its name in quotes. Projects: {list}'],
  needTask: ['Кадом вазифа? Номи онро дар нохунак нависед. Вазифаҳои кушода: {list}', 'Какая задача? Напишите её название в кавычках. Открытые задачи: {list}', 'Which task? Write its name in quotes. Open tasks: {list}'],
  needEmployee: ['Ба кӣ супорам? Кормандон: {list}', 'Кому назначить? Сотрудники: {list}', 'Who should be assigned? Employees: {list}'],
  needDeadline: ['То кадом сана? Масалан: «то 25.12.2026» ё «дар 2 ҳафта».', 'До какой даты? Например: «до 25.12.2026» или «за 2 недели».', 'Until when? For example "by 25.12.2026" or "in 2 weeks".'],
  kpi: ['KPI: {kpi}', 'KPI: {kpi}', 'KPI: {kpi}'],
  drafted: ['Нақша аз шаблон тартиб дода шуд, баъди тасдиқ метавонед онро иваз кунед.', 'План составлен по шаблону, после подтверждения его можно изменить.', 'The plan was drafted from a template; you can change it after confirming.'],
  goalNoFinance: ['Маълумоти молия нест, бинобар ин нуқтаи оғоз маълум нест.', 'Финансовых данных нет, поэтому исходная точка неизвестна.', 'There is no finance data, so the starting point is unknown.'],
  goalRevenue: ['Ҳоло ({month}): даромад {revenue} {currency}.', 'Сейчас ({month}): выручка {revenue} {currency}.', 'Now ({month}): revenue {revenue} {currency}.'],
  goalExpenses: ['Ҳоло ({month}): хароҷот {expenses} {currency}. Моддаҳои калон: {top}.', 'Сейчас ({month}): расходы {expenses} {currency}. Крупные статьи: {top}.', 'Now ({month}): expenses {expenses} {currency}. Largest items: {top}.'],
  pastDeadline: ['Ин сана гузаштааст.', 'Эта дата уже прошла.', 'That date is in the past.'],
  none: ['нест', 'нет', 'none'],
  noData: ['Маълумот нест.', 'Данных нет.', 'No data.'],
  done: ['✓ Иҷро шуд: {what}', '✓ Выполнено: {what}', '✓ Done: {what}'],
  cancelled: ['Бекор шуд.', 'Отменено.', 'Cancelled.'],
  failed: ['Иҷро нашуд: {reason}', 'Не выполнено: {reason}', 'Failed: {reason}'],
  paused: ['AI қатъ аст. Аввал онро дар «Мағзи CEO AI» давом диҳед.', 'AI на паузе. Сначала возобновите его в «Мозге CEO AI».', 'AI is paused. Resume it in “CEO AI Brain” first.'],
  progressLine: ['«{name}»: {percent}%, вазифаҳо {done}/{total}, дермонда {overdue}, мӯҳлат {deadline}.', '«{name}»: {percent}%, задачи {done}/{total}, просрочено {overdue}, срок {deadline}.', '“{name}”: {percent}%, tasks {done}/{total}, overdue {overdue}, deadline {deadline}.'],
  reportHead: ['Гузориш: «{name}»', 'Отчёт: «{name}»', 'Report: “{name}”'],
  reportTask: ['• {title} — {status}, {who}', '• {title} — {status}, {who}', '• {title} — {status}, {who}'],
  verifyLine: ['«{name}»: гузоришҳои тасдиқшуда {verified}/{reports}, вазифаҳои иҷрошуда {done}/{total}. {verdict}', '«{name}»: подтверждённых отчётов {verified}/{reports}, выполнено задач {done}/{total}. {verdict}', '“{name}”: verified reports {verified}/{reports}, tasks done {done}/{total}. {verdict}'],
  verdictYes: ['Ҳамаи вазифаҳо иҷро ва гузоришҳо тасдиқ шудаанд.', 'Все задачи выполнены, отчёты подтверждены.', 'All tasks are done and the reports verified.'],
  verdictNo: ['Натиҷа ҳанӯз тасдиқ нашудааст.', 'Результат пока не подтверждён.', 'The result is not confirmed yet.'],
  briefing: ['Брифинг: вазифаҳои имрӯз {today}, дермонда {overdue}, лоиҳаҳои фаъол {active}, мушкилдор {problem}, қарорҳои интизор {decisions}.', 'Брифинг: задач на сегодня {today}, просрочено {overdue}, активных проектов {active}, проблемных {problem}, решений ожидает {decisions}.', 'Briefing: due today {today}, overdue {overdue}, active projects {active}, problem projects {problem}, decisions pending {decisions}.'],
  overdueHead: ['Вазифаҳои дермонда: {count}', 'Просроченные задачи: {count}', 'Overdue tasks: {count}'],
  finance: ['{from}–{to}: даромад {revenue}, хароҷот {expenses}, фоида {profit} {currency}, маржа {margin}.', '{from}–{to}: выручка {revenue}, расходы {expenses}, прибыль {profit} {currency}, маржа {margin}.', '{from}–{to}: revenue {revenue}, expenses {expenses}, profit {profit} {currency}, margin {margin}.'],
  kpiLine: ['• {employee}: {name} — нақша {plan}, иҷро {fact}', '• {employee}: {name} — план {plan}, факт {fact}', '• {employee}: {name} — plan {plan}, actual {fact}'],
  teamHead: ['Самаранокии даста: {score}. Вазифаҳо {done}/{total}, дермонда {overdue}.', 'Эффективность команды: {score}. Задачи {done}/{total}, просрочено {overdue}.', 'Team efficiency: {score}. Tasks {done}/{total}, overdue {overdue}.'],
  teamLine: ['• {name}: {score}, вазифаҳо {done}/{total}', '• {name}: {score}, задачи {done}/{total}', '• {name}: {score}, tasks {done}/{total}'],
  analysisHead: ['Аз рӯйи маълумоти ширкат:', 'По данным компании:', 'From company data:'],
  analysisOk: ['Мушкилии намоён нест.', 'Явных проблем нет.', 'No visible problems.'],
  documents: ['Дар пойгоҳи дониш: {list}', 'В базе знаний: {list}', 'In the knowledge base: {list}'],
  documentSaved: ['Ҳуҷҷати «{name}» ба пойгоҳи дониш илова шуд ({chars} аломат).', 'Документ «{name}» добавлен в базу знаний ({chars} символов).', 'Document “{name}” was added to the knowledge base ({chars} characters).'],
  documentNoLlm: ['Барои таҳлили мазмун калиди AI лозим аст.', 'Для анализа содержания нужен ключ AI.', 'Analysing the content needs an AI key.'],
  what_CREATE_PROJECT: ['лоиҳаи «{title}», мӯҳлат {deadline}, вазифаҳо: {steps}', 'проект «{title}», срок {deadline}, задач: {steps}', 'project “{title}”, deadline {deadline}, tasks: {steps}'],
  what_CREATE_TASK: ['вазифаи «{title}» дар лоиҳаи «{project}», масъул {employee}, мӯҳлат {deadline}', 'задача «{title}» в проекте «{project}», ответственный {employee}, срок {deadline}', 'task “{title}” in project “{project}”, assignee {employee}, deadline {deadline}'],
  what_CREATE_GOAL: ['ҳадафи «{title}» дар стратегияи «{strategy}», нишондод {target}', 'цель «{title}» в стратегии «{strategy}», показатель {target}', 'goal “{title}” in strategy “{strategy}”, target {target}'],
  what_CREATE_STRATEGY: ['стратегияи «{title}», мӯҳлат {deadline}', 'стратегия «{title}», срок {deadline}', 'strategy “{title}”, until {deadline}'],
  needStrategy: ['Аввал стратегия созед, масалан: «Стратегияи нав соз: Афзоиши фоида».', 'Сначала создайте стратегию, например: «Создай стратегию «Рост прибыли» за 12 месяцев».', 'Create a strategy first, for example: “Create a strategy "Profit growth" in 12 months”.'],
  what_CREATE_PLAN: ['нақша барои «{project}», қадамҳо: {steps}', 'план для «{project}», шагов: {steps}', 'plan for “{project}”, steps: {steps}'],
  what_SET_DEADLINE: ['мӯҳлати «{title}» то {deadline}', 'срок «{title}» до {deadline}', 'deadline of “{title}” to {deadline}'],
  what_SET_ASSIGNEE: ['масъули «{title}»: {employee}', 'ответственный за «{title}»: {employee}', 'assignee of “{title}”: {employee}'],
  alert_loss: ['Зиён {amount} {currency}', 'Убыток {amount} {currency}', 'Loss of {amount} {currency}'],
  alert_revenueDrop: ['Даромад {percent}% кам шуд', 'Выручка снизилась на {percent}%', 'Revenue fell by {percent}%'],
  alert_expenseGrowth: ['Хароҷот {percent}% зиёд шуд', 'Расходы выросли на {percent}%', 'Expenses grew by {percent}%'],
  alert_projectLate: ['Мӯҳлати лоиҳаи «{name}» гузаштааст', 'Срок проекта «{name}» прошёл', 'Project “{name}” is past its deadline'],
  alert_projectProblem: ['Лоиҳаи «{name}»: дермонда {overdue}, боздошта {blocked}', 'Проект «{name}»: просрочено {overdue}, заблокировано {blocked}', 'Project “{name}”: overdue {overdue}, blocked {blocked}'],
  alert_overdue: ['Вазифаҳои дермонда: {count}', 'Просроченных задач: {count}', 'Overdue tasks: {count}'],
  alert_kpiBelow: ['{employee}: {name} аз нақша {percent}% кам', '{employee}: {name} ниже плана на {percent}%', '{employee}: {name} is {percent}% below plan'],
  alert_kpiAbove: ['{employee}: {name} аз нақша {percent}% зиёд', '{employee}: {name} выше плана на {percent}%', '{employee}: {name} is {percent}% above plan'],
  alert_review: ['Гузоришҳои интизори санҷиш: {count}', 'Отчётов ждут проверки: {count}', 'Reports to review: {count}'],
  alert_decide: ['Қарорҳои интизор: {count}', 'Решений ожидает: {count}', 'Decisions pending: {count}'],
  alert_addFinance: ['Маълумоти молияро дохил кунед', 'Внесите финансовые данные', 'Enter finance data'],
  alert_addKpi: ['Барои кормандон KPI муқаррар кунед', 'Задайте KPI сотрудникам', 'Set KPIs for employees'],
};

const INDEX: Record<AppLang, number> = { tg: 0, ru: 1, en: 2 };

export function say(lang: AppLang, key: string, params: Record<string, string | number> = {}): string {
  const text = TEXTS[key]?.[INDEX[lang]] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? '—'));
}
