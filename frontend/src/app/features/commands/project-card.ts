import { HomeProject } from '../../core/services/api.service';
import { IconName } from '../../shared/components/icon/icon.component';

export type CardTone = 'gold' | 'grey' | 'blue' | 'green' | 'red';

export const STATUS_TONE: Record<HomeProject['status'], CardTone> = {
  new: 'blue',
  planned: 'blue',
  work: 'gold',
  paused: 'grey',
  attention: 'red',
  done: 'green',
  archived: 'grey',
  cancelled: 'grey',
};

/** First match wins, so the warning patterns precede the general ones. */
const ICON_RULES: [RegExp, IconName, boolean?][] = [
  [/проблем|мушкил|problem|risk|риск/i, 'warn', true],
  [/паден|пастшав|drop|decline|снижен.*продаж/i, 'drop', true],
  [/расход|хароҷот|харочот|expens|cost|бюджет/i, 'wallet'],
  [/нов\S* рын|бозори нав|new market|карт/i, 'map'],
  [/рын|бозор|market(?!ing)/i, 'globe'],
  [/сотрудник|команд|корманд|коргар|даста|employee|team|персонал/i, 'users'],
  [/план|нақша|накша|цел|мақсад|plan|goal/i, 'target'],
  [/прибыл|фоида|рост|продаж|фурӯш|фуруш|даромад|profit|growth|sales|revenue/i, 'growth'],
];

export function projectIcon(name: string): { icon: IconName; alert: boolean } {
  const rule = ICON_RULES.find(([pattern]) => pattern.test(name));
  return { icon: rule?.[1] ?? 'folder', alert: !!rule?.[2] };
}
