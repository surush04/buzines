import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslationService } from '../../core/i18n/translation.service';
import { Diagnostic, JourneyApi, Proposal } from '../../core/services/journey-api.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

type ListKey = 'departments' | 'positions' | 'goals' | 'plans' | 'projects' | 'kpis' | 'tasks';

@Component({
  selector: 'app-proposal',
  standalone: true,
  imports: [FormsModule, TranslatePipe, IconComponent],
  template: `
    <div class="card">
      <h2>{{ 'prop.title' | t }}</h2>
      <p class="hint">{{ 'prop.lead' | t }}</p>

      @if (draft(); as p) {
        <details open>
          <summary>{{ 'prop.profile' | t }}</summary>
          @for (k of profileKeys; track k) {
            @if (editing()) {
              <label>{{ 'prop.p.' + k | t }}<input [(ngModel)]="p.profile[k]" maxlength="2000" /></label>
            } @else {
              <p><small>{{ 'prop.p.' + k | t }}</small> {{ p.profile[k] || ('diag.noData' | t) }}</p>
            }
          }
        </details>

        <details open>
          <summary>{{ 'prop.strategy' | t }}</summary>
          @if (editing()) {
            <label>{{ 'prop.name' | t }}<input [(ngModel)]="p.strategy.title" maxlength="200" /></label>
            <label>{{ 'prop.direction' | t }}<input [(ngModel)]="p.strategy.direction" maxlength="500" /></label>
            <label>{{ 'prop.result' | t }}<textarea rows="2" [(ngModel)]="p.strategy.desiredResult" maxlength="2000"></textarea></label>
            <label>{{ 'prop.months' | t }}<input type="number" min="1" max="60" [(ngModel)]="p.strategy.months" /></label>
          } @else {
            <p><b>{{ p.strategy.title }}</b></p>
            <p>{{ p.strategy.direction }}</p>
            <p>{{ p.strategy.desiredResult }}</p>
            <p><small>{{ 'prop.months' | t }}</small> {{ p.strategy.months }}</p>
          }
        </details>

        @for (list of lists; track list) {
          <details [open]="list === 'positions' || list === 'goals'">
            <summary>{{ 'prop.' + list | t }} <span>{{ p[list].length }}</span></summary>
            @for (item of items(p, list); track item.id) {
              <div class="item">
                @if (editing()) {
                  <input [ngModel]="item.label" (ngModelChange)="rename(list, item.id, $event)" maxlength="200" />
                  @if (list === 'kpis') { <input class="num" type="number" [ngModel]="item.target" (ngModelChange)="setTarget(item.id, $event)" [placeholder]="'prop.target' | t" /> }
                  <button type="button" [attr.aria-label]="'chat.delete' | t" (click)="drop(list, item.id)"><app-icon name="trash" /></button>
                } @else {
                  <div><b>{{ item.label }}</b>@for (n of item.notes; track $index) { <small>{{ n }}</small> }</div>
                }
              </div>
            }
            @if (editing() && (list === 'departments' || list === 'positions' || list === 'goals')) {
              <button type="button" class="add" (click)="add(list)"><app-icon name="plus" />{{ 'prop.add' | t }}</button>
            }
          </details>
        }

        <details>
          <summary>{{ 'prop.recommendations' | t }} <span>{{ p.recommendations.length }}</span></summary>
          <ul>@for (r of p.recommendations; track $index) { <li>{{ r }}</li> }</ul>
        </details>
        <details>
          <summary>{{ 'prop.findings' | t }}</summary>
          @for (s of session().stages; track s.key) {
            @for (f of s.result?.findings ?? []; track $index) {
              <div class="finding">
                <em [class.fact]="f.kind === 'FACT'">{{ 'prop.f.' + f.kind | t }}</em> {{ f.text }}
                <small>{{ 'prop.conf' | t }}: {{ 'prop.c.' + f.confidence | t }} · {{ 'prop.source' | t }}: {{ sourceNames(f.sources) || '—' }} · {{ f.obtainedAt.slice(0, 10) }}</small>
              </div>
            }
          }
        </details>
        <details>
          <summary>{{ 'diag.missing' | t }} <span>{{ p.missing.length }}</span></summary>
          <ul>@for (m of p.missing; track $index) { <li>{{ m }}</li> }</ul>
        </details>
      }

      <p class="hint">{{ 'prop.note' | t }}</p>
      @if (error()) { <p class="err">{{ error() }}</p> }
      <div class="row">
        @if (editing()) {
          <button type="button" class="gold" [disabled]="busy()" (click)="save()">{{ 'chat.save' | t }}</button>
          <button type="button" class="plain" (click)="cancel()">{{ 'prop.cancel' | t }}</button>
        } @else {
          <button type="button" class="gold" [disabled]="busy()" (click)="approve()">{{ 'prop.approve' | t }}</button>
          <button type="button" class="plain" [disabled]="busy()" (click)="editing.set(true)">{{ 'prop.edit' | t }}</button>
          <button type="button" class="plain" [disabled]="busy()" (click)="reopen.emit()">{{ 'prop.answers' | t }}</button>
        }
      </div>
      <p class="hint">{{ 'prop.discuss' | t }}</p>
    </div>
  `,
  styles: `
    :host { display: block; margin-top: 8px; }
    .card { padding: 24px; border: 1px solid #e5c172; border-radius: 20px; background: #fffdf8; font-size: 14px; }
    h2 { font-size: 20px; font-weight: 800; }
    .hint { margin: 8px 0 14px; color: #6f675c; }
    details { border-top: 1px solid #efe4d1; padding: 10px 0; }
    summary { cursor: pointer; font-size: 15px; font-weight: 800; }
    summary span { font-weight: 600; color: #8a8175; }
    p { margin: 6px 0; overflow-wrap: anywhere; }
    small { display: block; font-size: 12px; color: #7d7468; white-space: pre-line; }
    label { display: block; margin: 8px 0; font-size: 12px; font-weight: 700; color: #6f675c; }
    input, textarea { width: 100%; padding: 8px 11px; border: 1px solid #eadfce; border-radius: 10px; background: #fff; font-size: 14px; font-weight: 400; }
    .item { display: flex; align-items: center; gap: 8px; padding: 7px 0; border-bottom: 1px dashed #efe4d1; }
    .item input.num { width: 120px; flex: none; }
    .item button { padding: 6px; color: #a3231b; }
    app-icon { width: 16px; height: 16px; }
    .add { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-weight: 700; color: #96690b; }
    ul { padding-left: 18px; list-style: disc; }
    li { margin: 5px 0; }
    .finding { padding: 8px 0; border-bottom: 1px dashed #efe4d1; }
    em { padding: 2px 8px; border-radius: 6px; background: #fdf0d0; font-size: 12px; font-style: normal; font-weight: 700; color: #8a5c00; }
    em.fact { background: #e2efdc; color: #2f6b1f; }
    .row { display: flex; flex-wrap: wrap; gap: 10px; }
    .gold, .plain { padding: 11px 20px; border-radius: 13px; font-weight: 700; }
    .gold { background: linear-gradient(#f3c85a, #e0a41e); color: #2a220c; }
    .plain { border: 1px solid #eadfce; background: #fff; }
    button:disabled { opacity: 0.5; }
    .err { padding: 10px 14px; border-radius: 10px; background: #fdeceb; color: #a3231b; }
  `,
})
export class ProposalComponent {
  private api = inject(JourneyApi);
  private i18n = inject(TranslationService);

  readonly session = input.required<Diagnostic>();
  readonly changed = output<Diagnostic>();
  readonly approved = output<string>();
  readonly reopen = output<void>();

  readonly draft = signal<Proposal | null>(null);
  readonly editing = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');

  readonly profileKeys = ['name', 'industry', 'description', 'products', 'geography', 'directions', 'audience'] as const;
  readonly lists: ListKey[] = ['departments', 'positions', 'goals', 'plans', 'projects', 'kpis', 'tasks'];
  private readonly questions = computed(() => new Map(this.session().summary.map((s) => [`answer:${s.key}`, s.question])));

  constructor() {
    effect(() => {
      const p = this.session().proposal;
      this.draft.set(p ? structuredClone(p) : null);
    });
  }

  sourceNames(ids: string[]) {
    return ids.map((id) => this.questions().get(id) ?? id.replace(/^document:/, '')).join('; ');
  }

  items(p: Proposal, list: ListKey): { id: string; label: string; target: number | null; notes: string[] }[] {
    const t = (k: string) => this.i18n.t(k);
    const pos = (id: string | null) => p.positions.find((x) => x.id === id)?.title;
    const pack = (id: string, label: string, notes: (string | null | undefined | false)[], target: number | null = null) => ({ id, label, target, notes: notes.filter((n): n is string => !!n) });
    const months = (n: number) => `${t('prop.months')}: ${n}`;
    const who = (id: string | null) => pos(id) && `${t('prop.responsible')}: ${pos(id)}`;
    switch (list) {
      case 'departments':
        return p.departments.map((x) => pack(x.id, x.name, [x.description]));
      case 'positions':
        return p.positions.map((x) => pack(x.id, x.title, [p.departments.find((d) => d.id === x.departmentId)?.name, pos(x.reportsToId) && `${t('prop.reportsTo')}: ${pos(x.reportsToId)}`, x.responsibilities, t('prop.vacant')]));
      case 'goals':
        return p.goals.map((x) => pack(x.id, x.title, [x.description, x.expectedResult, months(x.months)]));
      case 'plans':
        return p.plans.map((x) => pack(x.id, x.title, [`${t('prop.goal')}: ${p.goals.find((g) => g.id === x.goalId)?.title}`, x.stages.map((s, i) => `${i + 1}. ${s}`).join('\n'), x.resources && `${t('prop.resources')}: ${x.resources}`, who(x.responsibleId), months(x.months)]));
      case 'projects':
        return p.projects.map((x) => pack(x.id, x.title, [x.description, x.expectedResult, months(x.months)]));
      case 'kpis':
        return p.kpis.map((x) => pack(x.id, x.name, [x.refId && (pos(x.refId) ?? p.departments.find((d) => d.id === x.refId)?.name), x.target === null ? t('prop.noTarget') : `${t('prop.target')}: ${x.target} ${x.unit}`], x.target));
      case 'tasks':
        return p.tasks.map((x) => pack(x.id, x.title, [p.projects.find((r) => r.id === x.projectId)?.title, who(x.responsibleId), `${t('prop.days')}: ${x.days}`]));
    }
  }

  private update(fn: (p: Proposal) => void) {
    const p = this.draft();
    if (!p) return;
    fn(p);
    this.draft.set({ ...p });
  }

  rename(list: ListKey, id: string, value: string) {
    this.update((p) => {
      const row = (p[list] as { id: string; title?: string; name?: string }[]).find((x) => x.id === id);
      if (!row) return;
      if ('name' in row) row.name = value;
      else row.title = value;
    });
  }

  setTarget(id: string, value: number | null) {
    this.update((p) => {
      const k = p.kpis.find((x) => x.id === id);
      if (k) k.target = value;
    });
  }

  /** Removes a record and what cannot exist without it. */
  drop(list: ListKey, id: string) {
    this.update((p) => {
      (p[list] as { id: string }[]) = (p[list] as { id: string }[]).filter((x) => x.id !== id);
      const goals = new Set(p.goals.map((x) => x.id));
      p.plans = p.plans.filter((x) => goals.has(x.goalId));
      const plans = new Set(p.plans.map((x) => x.id));
      p.projects = p.projects.filter((x) => plans.has(x.planId));
      const projects = new Set(p.projects.map((x) => x.id));
      p.tasks = p.tasks.filter((x) => projects.has(x.projectId));
    });
  }

  add(list: ListKey) {
    const id = `n${Date.now()}`;
    this.update((p) => {
      if (list === 'departments') p.departments.push({ id, name: '', description: '' });
      if (list === 'positions') p.positions.push({ id, title: '', departmentId: null, reportsToId: null, isHead: false, responsibilities: '' });
      if (list === 'goals') p.goals.push({ id, title: '', description: '', expectedResult: '', priority: 'MEDIUM', months: 12 });
    });
  }

  cancel() {
    const p = this.session().proposal;
    this.draft.set(p ? structuredClone(p) : null);
    this.editing.set(false);
  }

  save() {
    const p = this.draft();
    if (!p) return;
    this.busy.set(true);
    this.error.set('');
    this.api.saveProposal(this.session().id, p).subscribe({
      next: (s) => {
        this.busy.set(false);
        this.editing.set(false);
        this.changed.emit(s);
      },
      error: () => {
        this.busy.set(false);
        this.error.set(this.i18n.t('chat.err.generic'));
      },
    });
  }

  approve() {
    this.busy.set(true);
    this.error.set('');
    this.api.approve(this.session().id).subscribe({
      next: (r) => this.approved.emit(r.companyId),
      error: (err) => {
        this.busy.set(false);
        const key = `chat.err.${err.error?.message}`;
        const text = this.i18n.t(key);
        this.error.set(text === key ? this.i18n.t('chat.err.generic') : text);
      },
    });
  }
}
