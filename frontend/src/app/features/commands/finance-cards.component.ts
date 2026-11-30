import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HomeData, Overview } from '../../core/services/api.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { IconComponent, IconName } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

interface FinanceCard {
  key: 'revenue' | 'profit' | 'expenses' | 'margin';
  icon: IconName;
  value: string;
  /** Empty when there is no equal previous period to compare with. */
  change: string;
  down: boolean;
  arrow: IconName;
  line: string;
}

const CURRENCY: Record<string, (n: string) => string> = {
  USD: (n) => `$${n}`,
  RUB: (n) => `${n} ₽`,
  TJS: (n) => `${n} с.`,
};

@Component({
  selector: 'app-finance-cards',
  standalone: true,
  imports: [DatePipe, IconComponent, RouterLink, TranslatePipe],
  template: `
    <div class="grid">
      @for (card of cards(); track card.key) {
        <a routerLink="/finance" [queryParams]="{ view: card.key }" class="card" [class.down]="card.down" [class.off]="!finance()">
          <app-icon class="icon" [name]="card.icon" />
          <div class="text">
            <p class="label">{{ 'home.' + card.key | t }}</p>
            @if (finance()) {
              <p class="value">{{ card.value }}</p>
              @if (card.change) {
                <p class="change"><app-icon [name]="card.arrow" />{{ card.change }}</p>
              }
            } @else {
              <p class="none">{{ 'home.notConnected' | t }}</p>
            }
          </div>
          @if (card.line) {
            <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
              <polygon [attr.points]="card.line + ' 100,30 0,30'" fill="currentColor" opacity="0.08" />
              <polyline [attr.points]="card.line" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
            </svg>
          }
        </a>
      }
    </div>
    @if (finance(); as f) {
      <div class="meta">
        <div class="periods" role="group">
          @for (p of periods; track p) {
            <button type="button" [class.on]="period() === p" [attr.aria-pressed]="period() === p" (click)="periodChange.emit(p)">{{ 'dash.period.' + p | t }}</button>
          }
        </div>
        <span>{{ f.from === f.to ? f.to : f.from + ' – ' + f.to }} · {{ f.currency }} · {{ 'finance.method.' + f.method | t }} · {{ 'home.updated' | t }} {{ f.updatedAt | date: 'dd.MM.yyyy HH:mm' }}</span>
        @for (w of f.warnings; track w) { <span class="warn">⚠ {{ 'home.warn.' + w | t }}</span> }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    p { margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    .card {
      position: relative; display: flex; gap: 12px; min-height: 94px; padding: 11px 14px; overflow: hidden;
      border: 1px solid var(--line); border-radius: 14px; background: var(--card); box-shadow: 0 2px 6px rgba(30, 30, 40, 0.05);
      color: var(--good);
    }
    .card.down { color: var(--bad); background: linear-gradient(120deg, var(--card) 45%, color-mix(in srgb, var(--bad) 5%, var(--card))); }
    .icon { width: 23px; height: 23px; margin-top: 2px; color: #7a5a22; }
    .text { position: relative; z-index: 1; min-width: 0; }
    .label { color: var(--text); font-size: 12.5px; white-space: nowrap; }
    .value { color: var(--text); font-size: 20px; font-weight: 700; line-height: 1.3; white-space: nowrap; }
    .none { margin-top: 3px; color: var(--muted); font-size: 12px; line-height: 1.3; }
    .change { display: flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 500; }
    .change app-icon { width: 14px; height: 14px; }
    svg[preserveAspectRatio] { position: absolute; right: 8px; bottom: 5px; width: 42%; height: 24px; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 7px; color: var(--muted); font-size: 11.5px; }
    .periods { display: flex; gap: 2px; }
    .periods button { padding: 2px 8px; border-radius: 7px; cursor: pointer; }
    .periods .on { background: var(--hover); color: var(--text); font-weight: 600; }
    .warn { color: #a8740d; }
    :host-context(.dark) .icon, :host-context(.dark) .warn { color: #d8a94c; }
    @media (max-width: 1500px), (max-height: 820px) {
      .card { min-height: 78px; padding: 6px 10px; gap: 8px; }
      .value { font-size: 17px; }
      .change { font-size: 12px; }
      .label { font-size: 11.5px; }
      .icon { width: 20px; height: 20px; }
      .meta { margin-top: 4px; font-size: 11px; }
    }
    @media (max-width: 760px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `,
})
export class FinanceCardsComponent {
  private i18n = inject(TranslationService);

  readonly periods: Overview['period'][] = ['month', 'quarter', 'year'];
  readonly finance = input.required<HomeData['finance']>();
  readonly period = input<Overview['period']>('month');
  readonly periodChange = output<Overview['period']>();

  readonly cards = computed<FinanceCard[]>(() => {
    const f = this.finance();
    const decimal = (n: number) => Math.abs(n).toFixed(1).replace('.', this.i18n.lang() === 'en' ? '.' : ',');
    const money = (n: number) => {
      const text = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
      return (n < 0 ? '−' : '') + (CURRENCY[f!.currency]?.(text) ?? `${text} ${f!.currency}`);
    };
    const card = (key: FinanceCard['key'], icon: IconName, isMargin = false): FinanceCard => {
      const value = f?.[key] ?? null;
      const diff = f?.change?.[key] ?? null;
      const down = diff !== null && diff < 0;
      return {
        key,
        icon,
        value: value === null ? '—' : isMargin ? `${value < 0 ? '−' : ''}${decimal(value)}%` : money(value),
        change: diff === null ? '' : `${down ? '−' : '+'}${decimal(diff)}${isMargin ? ` ${this.i18n.t('home.pp')}` : '%'}`,
        down,
        arrow: down ? 'downRight' : isMargin ? 'up' : 'upRight',
        line: sparkline(
          (f?.series ?? []).map((s) =>
            isMargin ? (s.profit === null || !s.revenue ? null : (s.profit / s.revenue) * 100) : s[key as 'revenue' | 'profit' | 'expenses'],
          ),
        ),
      };
    };
    return [card('revenue', 'coins'), card('profit', 'bars'), card('expenses', 'wallet'), card('margin', 'percent', true)];
  });
}

function sparkline(all: (number | null)[]): string {
  const values = all.filter((v): v is number => v !== null).slice(-8);
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  return values
    .map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(27 - ((v - min) / span) * 24).toFixed(1)}`)
    .join(' ');
}
