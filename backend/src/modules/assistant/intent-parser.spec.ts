import { bestMatch, parseDeadline, parseIntent, sanitizeIntent } from './intent-parser';

const now = new Date(2026, 10, 29, 12);
const day = (d?: Date) => d && `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

describe('parseIntent', () => {
  it.each([
    ['Создай проект «Рост прибыли» за 6 месяцев', 'CREATE_PROJECT', 'Рост прибыли'],
    ['Создай проект Открытие филиала', 'CREATE_PROJECT', 'Открытие филиала'],
    ['Лоиҳаи нав соз: Кушодани филиал', 'CREATE_PROJECT', 'Кушодани филиал'],
    ['Создай стратегию «Рост прибыли» за 12 месяцев', 'CREATE_STRATEGY', 'Рост прибыли'],
    ['Стратегияи нав соз: Васеъ кардани бозор', 'CREATE_STRATEGY', 'Васеъ кардани бозор'],
    ['Create a project Open new branch', 'CREATE_PROJECT', 'Open branch'],
    ['Добавь задачу «Обзвон клиентов» в проект «Рост прибыли»', 'CREATE_TASK', 'Обзвон клиентов'],
    ['Поставь задачу подготовить отчёт до завтра, назначь Мадина', 'CREATE_TASK', 'Подготовить отчёт'],
    ['Создай цель увеличить прибыль на 30%', 'CREATE_GOAL', 'Увеличить прибыль на 30%'],
  ])('%s', (text, kind, title) => {
    const intent = parseIntent(text, now);
    expect(intent.kind).toBe(kind);
    expect(intent.title).toBe(title);
  });

  it.each([
    ['Создай план действий для проекта «Рост прибыли»', 'CREATE_PLAN'],
    ['Барои лоиҳаи «Рост прибыли» нақша соз:\n1. Аввал\n2. Дуюм', 'CREATE_PLAN'],
    ['Измени срок проекта «Рост прибыли» до 25.12.2026', 'SET_DEADLINE'],
    ['Мӯҳлати лоиҳаи «Фурӯш»-ро то 25.12.2026 иваз кун', 'SET_DEADLINE'],
    ['Назначь Алишера на задачу «Обзвон клиентов»', 'SET_ASSIGNEE'],
    ['Покажи прогресс проекта «Рост прибыли»', 'PROGRESS'],
    ['Пешрафти лоиҳаҳоро нишон деҳ', 'PROGRESS'],
    ['Сформируй отчёт по проекту «Рост прибыли»', 'REPORT'],
    ['Проверь результат проекта «Рост прибыли»', 'VERIFY'],
    ['Утренний брифинг', 'BRIEFING'],
    ['Какие задачи просрочены?', 'OVERDUE'],
    ['Какая у нас выручка?', 'FINANCE'],
    ['Найди проект по продажам', 'FIND_PROJECT'],
    ['Исследуй рынок и конкурентов', 'MARKET'],
    ['Какие есть проблемы в компании?', 'ANALYSIS'],
    ['Привет', 'CHAT'],
    ['привет как ты', 'CHAT'],
    ['Как увеличить продажи?', 'CHAT'],
    ['Почему выросли расходы?', 'FINANCE'],
  ])('%s -> %s', (text, kind) => expect(parseIntent(text, now).kind).toBe(kind));

  it('keeps the project reference, target and steps', () => {
    expect(parseIntent('Добавь задачу «Обзвон» в проект «Рост прибыли»', now).project).toBe('Рост прибыли');
    expect(parseIntent('Создай цель увеличить прибыль на 30%', now)).toMatchObject({ target: 30, unit: '%' });
    expect(parseIntent('Создай план для проекта «А и Б»:\n1. Первый шаг\n2. Второй шаг', now).steps).toEqual(['Первый шаг', 'Второй шаг']);
    expect(parseIntent('Поставь задачу позвонить, ответственный Мадина', now).employee).toBe('Мадина');
  });
});

describe('goal statements', () => {
  it.each([
    ['Нам необходимо сократить расходы на 5% за три месяца.', 'Сократить расходы на 5%', '2027-2-27'],
    ['Увеличь прибыль компании на 30% за 6 месяцев. Что нужно сделать?', 'Увеличь прибыль компании на 30%', '2027-5-28'],
    ['Мехоҳам хароҷотро 5% кам кунам дар 3 моҳ', 'Хароҷотро 5% кам кунам', '2027-2-27'],
    ['We need to increase sales by 10% in two months', 'Increase sales by 10%', '2027-1-28'],
    ['привет хочу сокрашать расходы до 5% на этом месяце', 'Сокрашать расходы до 5%', '2026-11-30'],
  ])('%s', (text, title, deadline) => {
    const intent = parseIntent(text, now);
    expect(intent).toMatchObject({ kind: 'CREATE_PROJECT', title });
    expect(intent.goal).toBeTruthy();
    expect(day(intent.deadline)).toBe(deadline);
  });
});

describe('parseDeadline', () => {
  it.each([
    ['до 25.12.2026', '2026-12-25'],
    ['25.01', '2027-1-25'],
    ['2026-12-31', '2026-12-31'],
    ['за 2 недели', '2026-12-13'],
    ['дар 3 рӯз', '2026-12-2'],
    ['in 5 days', '2026-12-4'],
    ['завтра', '2026-11-30'],
    ['пагоҳ', '2026-11-30'],
    ['послезавтра', '2026-12-1'],
    ['до 31.02.2026', undefined],
    ['на 30%', undefined],
  ])('%s', (text, expected) => expect(day(parseDeadline(text, now).date)).toBe(expected));
});

describe('bestMatch', () => {
  const people = [{ n: 'Алишер Раҳимов' }, { n: 'Мадина Каримова' }];
  it('tolerates case endings and folded letters', () => {
    expect(bestMatch(people, (p) => p.n, 'назначь Алишера Рахимова')).toBe(people[0]);
  });
  it('refuses ambiguous or missing names', () => {
    const twins = [{ n: 'Рост продаж' }, { n: 'Рост прибыли' }];
    expect(bestMatch(twins, (p) => p.n, 'рост')).toBeNull();
    expect(bestMatch(people, (p) => p.n, 'Иван')).toBeNull();
  });
});

describe('sanitizeIntent', () => {
  it('drops unknown kinds and bad values', () => {
    expect(sanitizeIntent({ kind: 'DROP_TABLE', deadline: 'x', target: 'y', steps: [1, 'ok step'] }, now)).toEqual({
      kind: 'CHAT', title: undefined, project: undefined, task: undefined, employee: undefined,
      goal: undefined, deadline: undefined, target: undefined, unit: undefined, steps: ['ok step'],
    });
  });
});
