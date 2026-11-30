import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Overview } from '../../core/services/api.service';
import { KpiKey, StrategyPage, Triple } from '../../core/services/strategy-api.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-kpi-panel',
  standalone: true,
  imports: [DecimalPipe, RouterLink, IconComponent, TranslatePipe],
  template: `
    <header>
      <app-icon name="bars" />
      <h2>{{ 'st.kpi' | t }}</h2>
      <button type="button" class="dots" [attr.aria-label]="'nav.more' | t" [attr.aria-expanded]="menu()" (click)="menu.set(!menu())">•••</button>
      @if (menu()) {
        <div class="back" (click)="menu.set(false)"></div>
        <div class="menu">
          <div class="periods">
            @for (p of periods; track p) { <button type="button" [class.on]="data().period === p" (click)="periodChange.emit(p)">{{ 'dash.period.' + p | t }}</button> }
          </div>
          <label><input type="checkbox" [checked]="showFact()" (change)="showFact.set(!showFact())" />{{ 'st.showFact' | t }}</label>
          <label><input type="checkbox" [checked]="showPlan()" (change)="showPlan.set(!showPlan())" />{{ 'st.showPlan' | t }}</label>
          <label><input type="checkbox" [checked]="showPrevious()" (change)="showPrevious.set(!showPrevious())" />{{ 'st.showPrevious' | t }}</label>
          <button type="button" (click)="menu.set(false); editPlan.emit()">{{ 'st.editPlan' | t }}</button>
          <a [routerLink]="'/finance'" [queryParams]="{ view: key() }">{{ 'st.details' | t }}</a>
        </div>
      }
    </header>
    <div class="cards">
      @for (k of keys; track k) {
        <button type="button" [class.on]="key() === k" [attr.aria-pressed]="key() === k" [title]="hint(k)" (click)="key.set(k)">
          <span>{{ 'home.' + k | t }}</span>
          @if (data().fact) {
            @if (change(k); as c) { <b [class.bad]="!c.good">{{ c.value > 0 ? '↑ +' : '↓ −' }}{{ abs(c.value) | number: '1.0-0' }}%</b> } @else { <b class="none">—</b> }
            <small>{{ attained(k) }}</small>
          } @else { <small class="none">{{ 'home.notConnected' | t }}</small> }
        </button>
      }
    </div>
    @if (chart(); as c) {
      <svg viewBox="0 0 300 80" preserveAspectRatio="none" role="img" [attr.aria-label]="'st.kpi' | t">
        @if (showPrevious() && c.previous) { <polyline [attr.points]="c.previous" fill="none" stroke="#a5a7ae" stroke-width="1.3" vector-effect="non-scaling-stroke" /> }
        @if (showPlan() && c.plan) { <polyline [attr.points]="c.plan" fill="none" stroke="#6d6f76" stroke-width="1.3" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" /> }
        @if (showFact() && c.fact) {
          <polygon [attr.points]="c.area" fill="#d8a94c" opacity="0.14" />
          <polyline [attr.points]="c.fact" fill="none" stroke="#b98a2e" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        }
      </svg>
    } @else { <p class="empty">{{ 'st.noSeries' | t }}</p> }
    @if (data().fact; as f) {
      <p class="meta">{{ f.from === f.to ? f.to : f.from + ' – ' + f.to }} · {{ f.currency }}@for (w of data().warnings; track w) { · ⚠ {{ 'home.warn.' + w | t }} }</p>
    }
  `,
  styles: `
    :host { position: relative; display: flex; flex-direction: column; min-width: 0; padding: 14px 15px 12px; border: 1px solid var(--line); border-radius: 18px; background: var(--card); }
    header { display: flex; align-items: center; gap: 10px; }
    header app-icon { width: 22px; height: 22px; color: #a87a26; }
    h2 { flex: 1; min-width: 0; margin: 0; overflow: hidden; font-size: 14.5px; font-weight: 600; letter-spacing: -0.035em; text-overflow: ellipsis; white-space: nowrap; }
    button, a { cursor: pointer; }
    .dots { padding: 2px 4px; font-size: 10px; letter-spacing: 1px; }
    .back { position: fixed; inset: 0; z-index: 19; }
    .menu { position: absolute; top: 42px; right: 12px; z-index: 20; display: grid; gap: 2px; width: 220px; padding: 8px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); box-shadow: 0 12px 32px rgba(30, 30, 40, 0.18); font-size: 13px; }
    .menu label, .menu > button, .menu a { display: flex; gap: 8px; padding: 6px 8px; border-radius: 8px; text-align: left; }
    .menu > button:hover, .menu a:hover { background: var(--soft); }
    .periods { display: flex; gap: 3px; }
    .periods button { flex: 1; padding: 4px; border-radius: 8px; font-size: 12px; }
    .periods .on { background: var(--soft); font-weight: 600; }
    .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; margin: 14px 0 10px; }
    .cards button { min-width: 0; padding: 8px 6px; border: 1px solid transparent; border-radius: 11px; background: var(--soft); text-align: center; }
    .cards .on { border-color: #d8b467; }
    .cards span { display: block; font-size: 12px; }
    .cards b { display: block; margin-top: 3px; color: var(--good); font-size: 15px; font-weight: 600; white-space: nowrap; }
    .cards b.bad { color: var(--bad); }
    .cards small { display: block; color: var(--muted); font-size: 10px; line-height: 1.25; }
    .cards .none { color: var(--muted); }
    svg { flex: 1; width: 100%; min-height: 62px; }
    .empty, .meta { margin: 0; color: var(--muted); font-size: 11px; }
    .empty { flex: 1; padding: 16px 0; text-align: center; }
  `,
})
export class KpiPanelComponent {
  readonly data = input.required<StrategyPage['kpi']>();
  readonly periodChange = output<Overview['period']>();
  readonly editPlan = output<void>();

  readonly keys: KpiKey[] = ['profit', 'revenue', 'expenses'];
  readonly periods: Overview['period'][] = ['month', 'quarter', 'year'];
  readonly key = signal<KpiKey>('profit');
  readonly menu = signal(false);
  readonly showFact = signal(true);
  readonly showPlan = signal(true);
  readonly showPrevious = signal(false);

  readonly abs = Math.abs;

  /** Lower expenses are good news, lower revenue is not. */
  change(k: KpiKey) {
    const value = this.data().fact?.change?.[k] ?? null;
    if (value === null || !Math.round(value)) return null;
    return { value, good: k === 'expenses' ? value < 0 : value > 0 };
  }

  attained(k: KpiKey) {
    const fact = this.data().fact?.[k] ?? null;
    const plan = this.data().plan[k];
    if (fact === null || plan === null || plan <= 0) return '';
    return `${Math.round((fact / plan) * 100)}%`;
  }

  hint(k: KpiKey) {
    const n = (x: number | null | undefined) => (x === null || x === undefined ? '—' : Math.round(x).toLocaleString('en-US'));
    return `${n(this.data().fact?.[k])} / ${n(this.data().plan[k])} ${this.data().currency ?? ''}`;
  }

  readonly chart = computed(() => {
    const k = this.key();
    const months = this.data().months;
    const pick = (f: 'fact' | 'plan' | 'previous') => months.map((m) => (m[f] as Triple | null)?.[k] ?? null);
    const series = { fact: pick('fact'), plan: pick('plan'), previous: pick('previous') };
    const all = [...series.fact, ...series.plan, ...series.previous].filter((v): v is number => v !== null);
    if (series.fact.filter((v) => v !== null).length + series.plan.filter((v) => v !== null).length < 2) return null;
    const min = Math.min(...all);
    const span = Math.max(...all) - min || 1;
    const points = (values: (number | null)[]) =>
      values
        .map((v, i) => (v === null ? null : `${((i / 11) * 300).toFixed(1)},${(74 - ((v - min) / span) * 66).toFixed(1)}`))
        .filter((p): p is string => p !== null);
    const fact = points(series.fact);
    const area = fact.length > 1 ? `${fact.join(' ')} ${fact.at(-1)!.split(',')[0]},80 ${fact[0].split(',')[0]},80` : '';
    const line = (p: string[]) => (p.length > 1 ? p.join(' ') : '');
    return { fact: line(fact), area, plan: line(points(series.plan)), previous: line(points(series.previous)) };
  });
}
