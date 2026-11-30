import { AppLang } from '../../infrastructure/ai/business-context.service';
import { fold } from './intent-parser';

export interface PlanStep {
  title: string;
  /** Share of the project duration after which the step is due, 0..1. */
  at: number;
  weight: number;
  roleHint: string;
  employeeId?: string;
  employeeName?: string;
}

type Topic = 'expenses' | 'sales' | 'opening' | 'generic';
type Row = [tg: string, ru: string, en: string, weight: number, roleHint: string];

const ROLES = {
  finance: 'бухгалтер accountant finance молия финанс accounting excel',
  sales: 'фурӯшанда продав sales фуруш customer',
  marketing: 'маркетинг marketing instagram реклам',
  manager: 'менеджер manager директор роҳбар management',
};

/** Starting plans used when no LLM is connected. The owner sees and confirms them before anything is created. */
const PLANS: Record<Topic, Row[]> = {
  expenses: [
    ['Ҷамъоварии ҳамаи хароҷоти 3 моҳи охир аз рӯйи категория', 'Собрать все расходы за последние 3 месяца по категориям', 'Collect all expenses of the last 3 months by category', 2, ROLES.finance],
    ['Ёфтани 5 моддаи калонтарини хароҷот', 'Определить 5 крупнейших статей расходов', 'Find the 5 largest expense items', 1, ROLES.finance],
    ['Гуфтушунид бо таъминкунандагон оид ба нарх', 'Провести переговоры с поставщиками о ценах', 'Negotiate prices with suppliers', 3, ROLES.manager],
    ['Қатъи хароҷоти нолозим', 'Отказаться от ненужных расходов', 'Cut unnecessary spending', 3, ROLES.manager],
    ['Муқоисаи натиҷа бо ҳадаф ва гузориш', 'Сравнить результат с целью и подготовить отчёт', 'Compare the result with the target and report', 2, ROLES.finance],
  ],
  sales: [
    ['Таҳлили фурӯши 3 моҳи охир', 'Проанализировать продажи за последние 3 месяца', 'Analyse sales of the last 3 months', 2, ROLES.sales],
    ['Муайян кардани маҳсулот ва муштариёни сердаромад', 'Выделить самые прибыльные товары и клиентов', 'Identify the most profitable products and customers', 1, ROLES.sales],
    ['Тайёр кардани пешниҳод ва таблиғ', 'Подготовить предложение и рекламу', 'Prepare the offer and advertising', 2, ROLES.marketing],
    ['Тамос бо муштариёни мавҷуда', 'Связаться с текущими клиентами', 'Contact existing customers', 3, ROLES.sales],
    ['Санҷиши ҳафтаинаи натиҷа ва ислоҳ', 'Еженедельно проверять результат и корректировать план', 'Review results weekly and adjust the plan', 2, ROLES.manager],
  ],
  opening: [
    ['Ҳисоби буҷет ва мӯҳлатҳо', 'Рассчитать бюджет и сроки', 'Calculate budget and schedule', 2, ROLES.finance],
    ['Интихоби ҷой ва шартнома', 'Выбрать место и заключить договор', 'Choose a location and sign the contract', 3, ROLES.manager],
    ['Ҳуҷҷат ва иҷозатномаҳо', 'Оформить документы и разрешения', 'Arrange documents and permits', 2, ROLES.manager],
    ['Ҷалби кормандон', 'Набрать сотрудников', 'Hire employees', 2, ROLES.manager],
    ['Таблиғ ва оғози кор', 'Провести рекламу и запуск', 'Advertise and launch', 2, ROLES.marketing],
  ],
  generic: [
    ['Муайян кардани нишондод ва вазъи ҷорӣ', 'Определить показатель и текущее состояние', 'Define the measure and the current state', 2, ROLES.manager],
    ['Тартиб додани рӯйхати корҳо', 'Составить список работ', 'List the work to be done', 1, ROLES.manager],
    ['Иҷрои корҳои асосӣ', 'Выполнить основные работы', 'Do the main work', 4, ROLES.manager],
    ['Санҷиши натиҷа ва гузориш', 'Проверить результат и подготовить отчёт', 'Check the result and report', 2, ROLES.manager],
  ],
};

export function planTopic(text: string): Topic {
  const s = fold(text);
  if (/расход|затрат|харочот|\bexpense|\bcost|экономи/.test(s)) return 'expenses';
  if (/выручк|продаж|прибыл|доход|клиент|фуруш|даромад|фоида|муштар|\bsales|\brevenue|\bprofit|\bcustomer/.test(s)) return 'sales';
  if (/откры|филиал|запуст|кушод|\bopen|\blaunch|\bbranch/.test(s)) return 'opening';
  return 'generic';
}

export function draftPlan(text: string, lang: AppLang): PlanStep[] {
  const index = { tg: 0, ru: 1, en: 2 }[lang];
  const rows = PLANS[planTopic(text)];
  return rows.map((row, i) => ({ title: row[index] as string, at: (i + 1) / rows.length, weight: row[3], roleHint: row[4] }));
}

/** Suggests the least loaded employee whose role or skills match the hint. */
export function suggestAssignees(
  steps: PlanStep[],
  people: { id: string; name: string; profile: string; load: number }[],
): PlanStep[] {
  const load = new Map(people.map((p) => [p.id, p.load]));
  return steps.map((step) => {
    const hints = fold(step.roleHint).split(/\s+/).filter((w) => w.length > 3);
    const fits = people.filter((p) => hints.some((h) => fold(p.profile).includes(h.slice(0, 6))));
    const [best] = [...fits].sort((a, b) => load.get(a.id)! - load.get(b.id)!);
    if (!best) return step;
    load.set(best.id, load.get(best.id)! + 1);
    return { ...step, employeeId: best.id, employeeName: best.name };
  });
}
