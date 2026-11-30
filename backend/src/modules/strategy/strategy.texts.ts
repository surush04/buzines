import { AppLang } from '../../infrastructure/ai/business-context.service';

type Row = [tg: string, ru: string, en: string];

/** For every finding: what is wrong, why, what to do, what it gives and what it needs. */
const PROBLEM: Record<string, Row> = {
  noGoals: ['Стратегия ҳадаф надорад.', 'У стратегии нет целей.', 'The strategy has no goals.'],
  noProgressData: ['Барои ҳисоби иҷрои стратегия маълумот нест.', 'Нет данных для расчёта выполнения стратегии.', 'There is no data to calculate strategy progress.'],
  strategyBehind: ['Стратегия {percent}% иҷро шудааст, вақт {passed}% гузашт.', 'Стратегия выполняется на {percent}%, прошло {passed}% срока.', 'The strategy is {percent}% done while {passed}% of the time has passed.'],
  strategyOnTrack: ['Стратегия {percent}% иҷро шудааст, вақт {passed}% гузашт.', 'Стратегия выполняется на {percent}%, прошло {passed}% срока.', 'The strategy is {percent}% done, {passed}% of the time has passed.'],
  goalNoValue: ['Ҳадафи «{name}»: қимати ҷорӣ ворид нашудааст.', 'Цель «{name}»: текущее значение не внесено.', 'Goal “{name}”: the current value was not entered.'],
  goalNoFinance: ['Ҳадафи «{name}»: манбаъи молия пайваст нест ё қимати аввала нест.', 'Цель «{name}»: финансовый источник не подключён или нет начального значения.', 'Goal “{name}”: finance is not connected or the starting value is missing.'],
  goalDone: ['Ҳадафи «{name}» иҷро шуд.', 'Цель «{name}» достигнута.', 'Goal “{name}” is reached.'],
  goalOnTrack: ['Ҳадафи «{name}» аз рӯйи нақша: {percent}%.', 'Цель «{name}» идёт по плану: {percent}%.', 'Goal “{name}” is on track: {percent}%.'],
  goalMissed: ['Мӯҳлати ҳадафи «{name}» гузашт, иҷро {percent}%.', 'Срок цели «{name}» прошёл, достигнуто {percent}%.', 'Goal “{name}” missed its deadline at {percent}%.'],
  goalBehind: ['Ҳадафи «{name}» ақиб мондааст: {percent}%, вақт {passed}%.', 'Цель «{name}» отстаёт: {percent}% при {passed}% срока.', 'Goal “{name}” lags: {percent}% at {passed}% of the time.'],
  goalNoPlan: ['Ҳадафи «{name}» нақша надорад.', 'У цели «{name}» нет плана.', 'Goal “{name}” has no plan.'],
  planNoProjects: ['Нақшаи «{name}» лоиҳа надорад.', 'В плане «{name}» нет проектов.', 'Plan “{name}” has no projects.'],
  planBehind: ['Нақшаи «{name}» ақиб мондааст: {percent}%, вақт {passed}%.', 'План «{name}» отстаёт: {percent}% при {passed}% срока.', 'Plan “{name}” lags: {percent}% at {passed}% of the time.'],
  projectLate: ['Мӯҳлати лоиҳаи «{name}» {days} рӯз пеш гузашт, иҷро {percent}%.', 'Срок проекта «{name}» прошёл {days} дн. назад, выполнено {percent}%.', 'Project “{name}” is {days} days late at {percent}%.'],
  projectBehind: ['Лоиҳаи «{name}» ақиб мондааст: {percent}%, вақт {passed}%.', 'Проект «{name}» отстаёт: {percent}% при {passed}% срока.', 'Project “{name}” lags: {percent}% at {passed}% of the time.'],
  tasksOverdue: ['Лоиҳаи «{name}»: вазифаҳои дермонда {count}, аз ҷумла «{task}».', 'Проект «{name}»: просрочено задач {count}, в том числе «{task}».', 'Project “{name}”: {count} overdue tasks, including “{task}”.'],
  tasksBlocked: ['Лоиҳаи «{name}»: вазифаҳои боздошта {count}, аз ҷумла «{task}».', 'Проект «{name}»: заблокировано задач {count}, в том числе «{task}».', 'Project “{name}”: {count} blocked tasks, including “{task}”.'],
  tasksUnassigned: ['Лоиҳаи «{name}»: вазифаҳои бе масъул {count}.', 'Проект «{name}»: задач без ответственного {count}.', 'Project “{name}”: {count} tasks without an assignee.'],
  projectNoTasks: ['Лоиҳаи «{name}» вазифа надорад.', 'В проекте «{name}» нет задач.', 'Project “{name}” has no tasks.'],
  kpiBelow: ['KPI «{name}» аз нақша {percent}% кам (нақша {plan}, иҷро {fact}).', 'KPI «{name}» ниже плана на {percent}% (план {plan}, факт {fact}).', 'KPI “{name}” is {percent}% below plan (plan {plan}, actual {fact}).'],
  kpiOk: ['KPI «{name}» дар ҳудуди нақша (нақша {plan}, иҷро {fact}).', 'KPI «{name}» в пределах плана (план {plan}, факт {fact}).', 'KPI “{name}” is within plan (plan {plan}, actual {fact}).'],
  budgetOver: ['Хароҷот аз нақша {percent}% зиёд ({fact} аз {plan} {currency}).', 'Расходы выше плана на {percent}% ({fact} при плане {plan} {currency}).', 'Expenses are {percent}% above plan ({fact} of {plan} {currency}).'],
  budgetOk: ['Хароҷот дар ҳудуди нақша ({fact} аз {plan} {currency}).', 'Расходы в пределах плана ({fact} при плане {plan} {currency}).', 'Expenses are within plan ({fact} of {plan} {currency}).'],
  overloaded: ['{name}: вазифаҳои кушода {count}.', '{name}: открытых задач {count}.', '{name} has {count} open tasks.'],
};

const ADVICE: Record<string, { reason: Row; solution: Row; result: Row; resources: Row; task?: Row }> = {
  noGoals: {
    reason: ['Бе ҳадаф натиҷаро чен кардан мумкин нест.', 'Без целей результат нельзя измерить.', 'Without goals the result cannot be measured.'],
    solution: ['Ҳадафи ченшаванда созед.', 'Создайте измеримые цели.', 'Create measurable goals.'],
    result: ['пешрафти стратегия ҳисоб мешавад', 'прогресс стратегии будет рассчитываться', 'strategy progress becomes measurable'],
    resources: ['вақти соҳиб', 'время владельца', "the owner's time"],
  },
  strategyBehind: {
    reason: ['Суръати иҷро аз ҷараёни вақт паст аст.', 'Темп выполнения ниже хода времени.', 'Progress is slower than time.'],
    solution: ['Аз ҳадафи аз ҳама ақибмонда оғоз кунед.', 'Начните с самой отстающей цели.', 'Start with the goal that lags most.'],
    result: ['стратегия ба ҷадвал бармегардад', 'стратегия вернётся в график', 'the strategy returns to schedule'],
    resources: ['масъулони ҳадафҳо', 'ответственные за цели', 'goal owners'],
  },
  goalNoValue: {
    reason: ['Манбаъи маълумот нест.', 'Нет источника данных.', 'There is no data source.'],
    solution: ['Қимати ҷориро дар ҳадаф ворид кунед.', 'Внесите текущее значение в цель.', 'Enter the current value of the goal.'],
    result: ['пешрафти воқеӣ маълум мешавад', 'станет виден реальный прогресс', 'real progress becomes visible'],
    resources: ['масъули ҳадаф', 'ответственный за цель', 'the goal owner'],
  },
  goalNoFinance: {
    reason: ['Молия ё қимати аввала нест.', 'Нет финансов или начального значения.', 'Finance or the starting value is missing.'],
    solution: ['Маълумоти молия ва қимати аввалаи ҳадафро ворид кунед.', 'Внесите финансовые данные и начальное значение цели.', 'Enter finance data and the starting value.'],
    result: ['пешрафт аз молия ҳисоб мешавад', 'прогресс будет считаться по финансам', 'progress is calculated from finance'],
    resources: ['маълумоти муҳосибот', 'данные бухгалтерии', 'accounting data'],
  },
  goalMissed: {
    reason: ['Натиҷа то мӯҳлат ба даст наомад.', 'Результат не достигнут к сроку.', 'The result was not reached in time.'],
    solution: ['Мӯҳлат ё нақшаро аз нав бинед.', 'Пересмотрите срок или план цели.', 'Revise the deadline or the plan.'],
    result: ['ҳадафи воқеӣ', 'реалистичная цель', 'a realistic goal'],
    resources: ['масъули ҳадаф', 'ответственный за цель', 'the goal owner'],
    task: ['Нақшаи ислоҳи ҳадафи «{name}»-ро тайёр кардан', 'Подготовить план корректировки цели «{name}»', 'Prepare a correction plan for goal “{name}”'],
  },
  goalBehind: {
    reason: ['Натиҷа аз ҷараёни вақт ақиб аст.', 'Результат отстаёт от хода времени.', 'The result lags behind time.'],
    solution: ['Лоиҳаҳои ин ҳадафро тезонед.', 'Ускорьте проекты этой цели.', "Speed up this goal's projects."],
    result: ['ҳадаф ба ҷадвал бармегардад', 'цель вернётся в график', 'the goal returns to schedule'],
    resources: ['иҷрокунандагони лоиҳаҳо', 'исполнители проектов', 'project teams'],
    task: ['Сабаби ақибмонии ҳадафи «{name}»-ро таҳлил ва чораҳо пешниҳод кардан', 'Разобрать причины отставания цели «{name}» и предложить меры', 'Analyse why goal “{name}” lags and propose measures'],
  },
  goalNoPlan: {
    reason: ['Роҳи расидан ба ҳадаф муайян нест.', 'Путь к цели не определён.', 'There is no path to the goal.'],
    solution: ['Барои ҳадаф нақша созед.', 'Создайте план для цели.', 'Create a plan for the goal.'],
    result: ['ҳадаф бо лоиҳаҳо пайваст мешавад', 'цель будет связана с проектами', 'the goal is linked to projects'],
    resources: ['масъули ҳадаф', 'ответственный за цель', 'the goal owner'],
  },
  planNoProjects: {
    reason: ['Нақша иҷрокунанда надорад.', 'План никем не выполняется.', 'Nobody carries the plan out.'],
    solution: ['Лоиҳа илова кунед.', 'Добавьте проект в план.', 'Add a project to the plan.'],
    result: ['нақша ба кор медарояд', 'план начнёт выполняться', 'the plan starts'],
    resources: ['даста', 'команда', 'a team'],
  },
  planBehind: {
    reason: ['Лоиҳаҳои нақша суст мераванд.', 'Проекты плана идут медленно.', "The plan's projects are slow."],
    solution: ['Лоиҳаи аз ҳама сустро аввал иҷро кунед.', 'Сосредоточьтесь на самом медленном проекте плана.', 'Focus on the slowest project.'],
    result: ['нақша ба ҷадвал бармегардад', 'план вернётся в график', 'the plan returns to schedule'],
    resources: ['иҷрокунандагони лоиҳаҳо', 'исполнители проектов', 'project teams'],
  },
  projectLate: {
    reason: ['Мӯҳлат гузашт, вазифаҳо нотамоманд.', 'Срок прошёл, задачи не завершены.', 'The deadline passed with open tasks.'],
    solution: ['Вазифаҳои боқимондаро тамом кунед ё мӯҳлатро иваз кунед.', 'Завершите оставшиеся задачи или перенесите срок.', 'Finish the remaining tasks or move the deadline.'],
    result: ['лоиҳа анҷом меёбад', 'проект будет завершён', 'the project is finished'],
    resources: ['дастаи лоиҳа', 'команда проекта', 'the project team'],
    task: ['Нақшаи анҷоми лоиҳаи «{name}»-ро тайёр кардан', 'Подготовить план завершения проекта «{name}»', 'Prepare a completion plan for “{name}”'],
  },
  projectBehind: {
    reason: ['Вазифаҳо аз ҷадвал сусттар иҷро мешаванд.', 'Задачи выполняются медленнее графика.', 'Tasks are slower than scheduled.'],
    solution: ['Иҷрои лоиҳаро тезонед.', 'Ускорьте реализацию проекта.', 'Speed the project up.'],
    result: ['лоиҳа ба ҷадвал бармегардад', 'проект вернётся в график', 'the project returns to schedule'],
    resources: ['иҷрокунандаи иловагӣ', 'дополнительный исполнитель', 'an additional performer'],
    task: ['Нақшаи тезонидани лоиҳаи «{name}»-ро тайёр кардан', 'Подготовить план ускорения проекта «{name}»', 'Prepare a speed-up plan for “{name}”'],
  },
  tasksOverdue: {
    reason: ['Вазифаҳо дар мӯҳлат иҷро нашуданд.', 'Задачи не выполнены в срок.', 'Tasks were not done in time.'],
    solution: ['«{task}»-ро анҷом диҳед ва гузориш гиред.', 'Завершите «{task}» и получите отчёт.', 'Finish “{task}” and get a report.'],
    result: ['пешрафти лоиҳа меафзояд', 'прогресс проекта вырастет', 'project progress grows'],
    resources: ['иҷрокунанда', 'исполнитель', 'the performer'],
    task: ['Сабаби дермонии «{task}»-ро муайян ва бартараф кардан', 'Выяснить и устранить причину просрочки «{task}»', 'Find and remove the cause of the delay of “{task}”'],
  },
  tasksBlocked: {
    reason: ['Монеа бартараф нашудааст.', 'Препятствие не устранено.', 'An obstacle was not removed.'],
    solution: ['Монеаи «{task}»-ро бартараф кунед.', 'Устраните препятствие «{task}».', 'Remove what blocks “{task}”.'],
    result: ['кор давом меёбад', 'работа продолжится', 'work continues'],
    resources: ['масъули лоиҳа', 'ответственный за проект', 'the project owner'],
    task: ['Монеаи вазифаи «{task}»-ро бартараф кардан', 'Устранить препятствие по задаче «{task}»', 'Remove the obstacle of task “{task}”'],
  },
  tasksUnassigned: {
    reason: ['Масъул таъин нашудааст.', 'Исполнители не назначены.', 'Nobody is assigned.'],
    solution: ['Масъул таъин кунед, аз «{task}».', 'Назначьте исполнителей, начните с «{task}».', 'Assign people, starting with “{task}”.'],
    result: ['ҳар вазифа масъул дорад', 'у каждой задачи есть исполнитель', 'every task has an owner'],
    resources: ['кормандони озод', 'свободные сотрудники', 'available employees'],
  },
  projectNoTasks: {
    reason: ['Лоиҳа ба вазифаҳо тақсим нашудааст.', 'Проект не разбит на задачи.', 'The project has no breakdown.'],
    solution: ['Лоиҳаро ба вазифаҳо тақсим кунед.', 'Разбейте проект на задачи.', 'Break the project into tasks.'],
    result: ['пешрафт чен мешавад', 'прогресс станет измеримым', 'progress becomes measurable'],
    resources: ['масъули лоиҳа', 'ответственный за проект', 'the project owner'],
    task: ['Рӯйхати корҳои лоиҳаи «{name}»-ро тартиб додан', 'Составить список работ проекта «{name}»', 'List the work of project “{name}”'],
  },
  kpiBelow: {
    reason: ['Иҷро аз нақша кам аст.', 'Факт ниже плана.', 'Actual is below plan.'],
    solution: ['Бо масъул сабабро муҳокима кунед.', 'Разберите причину с ответственным.', 'Discuss the cause with the owner.'],
    result: ['KPI ба нақша наздик мешавад', 'KPI приблизится к плану', 'the KPI approaches plan'],
    resources: ['масъули KPI', 'ответственный за KPI', 'the KPI owner'],
  },
  budgetOver: {
    reason: ['Хароҷоти воқеӣ аз нақша зиёд.', 'Фактические расходы выше плановых.', 'Actual expenses exceed plan.'],
    solution: ['Моддаҳои калонтарини хароҷотро тафтиш кунед.', 'Проверьте крупнейшие статьи расходов.', 'Review the largest expenses.'],
    result: ['хароҷот дар ҳудуди нақша', 'расходы в пределах плана', 'expenses within plan'],
    resources: ['муҳосиб', 'бухгалтер', 'an accountant'],
  },
  overloaded: {
    reason: ['Вазифаҳо нобаробар тақсим шудаанд.', 'Задачи распределены неравномерно.', 'Tasks are distributed unevenly.'],
    solution: ['Қисми вазифаҳоро ба дигарон диҳед.', 'Передайте часть задач другим.', 'Hand some tasks to others.'],
    result: ['хатари дермонӣ кам мешавад', 'риск просрочек снизится', 'lower risk of delays'],
    resources: ['кормандони озод', 'свободные сотрудники', 'available employees'],
  },
};

const SOURCE: Record<string, Row> = {
  strategy: ['Стратегия', 'Стратегия', 'Strategy'],
  goal: ['Ҳадафҳо', 'Цели', 'Goals'],
  plan: ['Нақшаҳо', 'Планы', 'Plans'],
  project: ['Лоиҳаҳо ва вазифаҳо', 'Проекты и задачи', 'Projects and tasks'],
  kpi: ['KPI', 'KPI', 'KPI'],
  finance: ['Молия', 'Финансы', 'Finance'],
  team: ['Кормандон', 'Сотрудники', 'Employees'],
};

const ANSWER: Record<string, Row> = {
  noProblems: ['Мушкилии намоён нест.', 'Явных проблем нет.', 'No visible problems.'],
  problems: ['Сабабҳо аз рӯйи маълумот:', 'Причины по данным:', 'Causes according to the data:'],
  goals: ['Ҳадафҳои зери хатар:', 'Цели под угрозой:', 'Goals at risk:'],
  projects: ['Лоиҳаҳое, ки суст мекунанд:', 'Проекты, которые тормозят:', 'Projects that slow things down:'],
  change: ['Чӣ бояд кард:', 'Что нужно сделать:', 'What to do:'],
  resources: ['Захираҳои лозим:', 'Необходимые ресурсы:', 'Resources needed:'],
  best: ['Аввал инҳо, зеро ба пешрафт бештар таъсир мерасонанд:', 'Сначала это, так как сильнее влияет на прогресс:', 'These first, as they affect progress most:'],
  currentFinance: ['Ҳоло ({month}): даромад {revenue}, хароҷот {expenses}, фоида {profit} {currency}.', 'Сейчас ({month}): выручка {revenue}, расходы {expenses}, прибыль {profit} {currency}.', 'Now ({month}): revenue {revenue}, expenses {expenses}, profit {profit} {currency}.'],
  noFinance: ['Маълумоти молия пайваст нест.', 'Финансовые данные не подключены.', 'Finance data is not connected.'],
  goalRevenue: ['Даромадро {percent}% зиёд кардан', 'Увеличить выручку на {percent}%', 'Raise revenue by {percent}%'],
  goalProfit: ['Фоидаро {percent}% зиёд кардан', 'Увеличить прибыль на {percent}%', 'Raise profit by {percent}%'],
  goalExpenses: ['Хароҷотро {percent}% кам кардан', 'Снизить расходы на {percent}%', 'Cut expenses by {percent}%'],
};

const INDEX: Record<AppLang, 0 | 1 | 2> = { tg: 0, ru: 1, en: 2 };
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? '—'));

export const problemText = (lang: AppLang, code: string, params: Record<string, string | number>) => fill(PROBLEM[code]?.[INDEX[lang]] ?? code, params);

export const answerText = (lang: AppLang, key: string, params: Record<string, string | number> = {}) => fill(ANSWER[key][INDEX[lang]], params);

export const sourceText = (lang: AppLang, kind: string) => SOURCE[kind]?.[INDEX[lang]] ?? kind;

export function adviceText(lang: AppLang, code: string, params: Record<string, string | number>) {
  const a = ADVICE[code];
  if (!a) return null;
  const t = (row: Row) => fill(row[INDEX[lang]], params);
  return { reason: t(a.reason), solution: t(a.solution), result: t(a.result), resources: t(a.resources), task: a.task ? t(a.task) : null };
}
