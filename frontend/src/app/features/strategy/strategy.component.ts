import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { ApiService, CompanyAlert, Overview } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import {
  FindingItem,
  GoalItem,
  HistoryRow,
  Impact,
  PlanItem,
  RoadmapProject,
  StrategyApiService,
  StrategyDraft,
  StrategyItem,
  StrategyPage,
  TaskProposal,
} from '../../core/services/strategy-api.service';
import { AlertListComponent } from '../../shared/components/alert-list/alert-list.component';
import { IconComponent, IconName } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { projectIcon } from '../commands/project-card';
import { EntityFormComponent, FormField, FormValue } from './entity-form.component';
import { KpiPanelComponent } from './kpi-panel.component';
import { DateChange, RoadmapComponent } from './roadmap.component';
import { StrategyAiComponent } from './strategy-ai.component';

type ListKind = 'strategies' | 'goals' | 'plans' | 'projects' | 'tasks';

type Modal =
  | { kind: 'strategy'; item: StrategyItem | null }
  | { kind: 'goal'; item: GoalItem | null }
  | { kind: 'goalView'; id: string }
  | { kind: 'plan'; item: PlanItem | null }
  | { kind: 'project'; item: RoadmapProject }
  | { kind: 'addProject'; plan: PlanItem }
  | { kind: 'list'; list: ListKind }
  | { kind: 'analytics' }
  | { kind: 'tasks' }
  | { kind: 'financePlan' };

interface Confirm {
  impacts: Impact[];
  canShift: boolean;
  retry: (shiftTasks: boolean) => void;
}

const REFRESH_MS = 60_000;
const dateInput = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const startOf = (day: string) => new Date(`${day}T00:00:00`).toISOString();
/** The whole last day belongs to the period. */
const endOf = (day: string) => new Date(`${day}T18:00:00`).toISOString();
const orNull = (v: unknown) => (v === '' || v === undefined ? null : v);

@Component({
  selector: 'app-strategy',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, NgTemplateOutlet, RouterLink, AlertListComponent, EntityFormComponent, IconComponent, KpiPanelComponent, RoadmapComponent, StrategyAiComponent, TranslatePipe],
  templateUrl: './strategy.component.html',
  styleUrl: './strategy.component.scss',
  host: { '(document:keydown.escape)': 'escape()', '(window:focus)': 'load()' },
})
export class StrategyComponent implements OnInit {
  private api = inject(ApiService);
  private strategyApi = inject(StrategyApiService);
  private company = inject(CompanyContextService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  readonly i18n = inject(TranslationService);
  private form = viewChild(EntityFormComponent);

  readonly data = signal<StrategyPage | null>(null);
  readonly alerts = signal<CompanyAlert[]>([]);
  readonly failed = signal('');
  readonly stale = signal(false);
  readonly aiBusy = signal(false);

  private readonly year = signal<number | null>(null);
  private readonly wanted = signal<string | null>(null);
  readonly period = signal<Overview['period']>('year');

  readonly modal = signal<Modal | null>(null);
  readonly confirm = signal<Confirm | null>(null);
  readonly saving = signal(false);
  readonly formError = signal('');
  readonly bellOpen = signal(false);
  readonly menuId = signal<string | null>(null);

  readonly history = signal<HistoryRow[]>([]);
  readonly goalCurrent = signal<number | null>(null);
  readonly proposals = signal<(TaskProposal & { on: boolean; day: string })[] | null>(null);
  readonly draftText = signal('');
  readonly draftGoals = signal<(StrategyDraft['goals'][number] & { on: boolean })[]>([]);
  readonly planMonths = signal<{ month: string; revenue: number | null; expenses: number | null }[]>([]);
  readonly planCurrency = signal('TJS');
  readonly newProject = signal('');
  readonly existingProject = signal('');
  readonly newDeadline = signal('');

  readonly priorities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  readonly icon = projectIcon;

  readonly selected = computed(() => this.data()?.strategies.find((s) => s.id === this.data()?.selectedId) ?? null);
  readonly problems = computed(() => (this.data()?.findings ?? []).filter((f) => f.level !== 'ok'));
  readonly aiState = computed(() => (this.stale() ? 'error' : this.aiBusy() ? 'busy' : (this.data()?.ai.state ?? null)));
  readonly tasks = computed(() => (this.data()?.plans ?? []).flatMap((p) => p.projects.flatMap((x) => x.tasks.map((t) => ({ ...t, project: x })))));
  readonly projects = computed(() => (this.data()?.plans ?? []).flatMap((p) => p.projects.map((x) => ({ ...x, plan: p }))));

  readonly chain = computed(() => {
    const c = this.data()?.counts;
    const t = (key: string, n: number) => this.i18n.t(`st.count.${key}`, { count: n });
    if (!c) return [];
    return [
      { list: 'strategies', icon: 'target', title: 'st.strategy', text: t('strategies', c.strategies) },
      { list: 'goals', icon: 'flag', title: 'st.goals', text: t('goals', c.goals) },
      { list: 'plans', icon: 'layers', title: 'st.plans', text: t('plans', c.plans) },
      { list: 'projects', icon: 'folder', title: 'st.projects', text: t('projects', c.projects) },
      { list: 'tasks', icon: 'clipboard', title: 'st.tasks', text: t('tasks', c.tasks) + (c.overdue ? ` · ${t('overdue', c.overdue)}` : '') },
      { list: 'kpi', icon: 'bars', title: 'st.resultKpi', text: c.kpi === null ? this.i18n.t('home.notConnected') : this.i18n.t('st.count.kpi', { count: c.kpi }) },
    ] as { list: ListKind | 'kpi'; icon: IconName; title: string; text: string }[];
  });

  readonly goal = computed(() => {
    const m = this.modal();
    return m?.kind === 'goalView' ? (this.data()?.goals.find((g) => g.id === m.id) ?? null) : null;
  });

  readonly goalPlans = computed(() => (this.data()?.plans ?? []).filter((p) => this.goal()?.planIds.includes(p.id)));
  readonly goalFindings = computed(() => (this.data()?.findings ?? []).filter((f) => f.link.kind === 'goal' && f.link.id === this.goal()?.id));

  constructor() {
    // The analysis is written by the server, so a new language needs a new page.
    effect(() => {
      this.i18n.lang();
      untracked(() => this.load());
    });
  }

  ngOnInit() {
    this.company.ensureCompany().subscribe({ next: () => this.load(), error: () => this.stale.set(true) });
    const timer = setInterval(() => this.load(), REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  load() {
    const id = this.company.companyId();
    if (!id) return;
    const key = [this.year(), this.wanted(), this.period()].join();
    this.strategyApi.page(this.year(), this.wanted(), this.period()).subscribe({
      next: (data) => {
        if (key !== [this.year(), this.wanted(), this.period()].join()) return;
        this.data.set(data);
        this.stale.set(false);
        this.failed.set('');
      },
      error: (err) => {
        this.stale.set(true);
        this.failed.set(this.message(err));
      },
    });
    this.api.getOverview(id, 'month').subscribe({ next: (o) => this.alerts.set(o.alerts) });
  }

  // ─── Header ──────────────────────────────────────────────────────────────────

  setYear(year: number) {
    this.year.set(Number(year));
    this.wanted.set(null);
    this.load();
  }

  setPeriod(p: Overview['period']) {
    this.period.set(p);
    this.load();
  }

  select(id: string) {
    this.wanted.set(id);
    this.load();
  }

  strategyById(id: string) {
    return this.data()?.strategies.find((s) => s.id === id) ?? null;
  }

  private money(value: number | null | undefined) {
    return value === null || value === undefined ? '—' : `${Math.round(value).toLocaleString('en-US')} ${this.data()?.kpi.currency ?? ''}`;
  }

  factOf(key: string) {
    return this.money(this.data()?.kpi.fact?.[key as 'profit' | 'revenue' | 'expenses']);
  }

  planOf(key: string) {
    return this.money(this.data()?.kpi.plan[key as 'profit' | 'revenue' | 'expenses']);
  }

  openChain(list: ListKind | 'kpi') {
    this.openModal(list === 'kpi' ? { kind: 'analytics' } : { kind: 'list', list });
  }

  openFinding(f: FindingItem) {
    const { kind, id } = f.link;
    this.bellOpen.set(false);
    if (kind === 'goal' && id) return this.viewGoal(id);
    if (kind === 'plan') {
      const plan = this.data()?.plans.find((p) => p.id === id);
      if (plan) this.openModal({ kind: 'plan', item: plan });
    } else if (kind === 'project') {
      const project = this.projects().find((p) => p.id === id);
      if (project) this.openModal({ kind: 'project', item: project });
    } else if (kind === 'finance') this.router.navigate(['/finance'], { queryParams: { view: 'expenses' } });
    else if (kind === 'team') this.router.navigate(['/employees']);
    else if (kind === 'kpi') this.router.navigate(['/ai-manager']);
    else this.openModal({ kind: 'analytics' });
  }

  // ─── Modals ──────────────────────────────────────────────────────────────────

  openModal(m: Modal) {
    this.menuId.set(null);
    this.formError.set('');
    this.draftText.set('');
    this.draftGoals.set([]);
    this.modal.set(m);
    if (m.kind === 'strategy' && m.item) this.loadHistory('strategy', m.item.id);
    else if (m.kind === 'plan' && m.item) this.loadHistory('plan', m.item.id);
    else this.history.set([]);
  }

  close() {
    this.modal.set(null);
    this.confirm.set(null);
    this.saving.set(false);
  }

  escape() {
    if (this.confirm()) this.confirm.set(null);
    else if (this.modal()) this.close();
    this.bellOpen.set(false);
    this.menuId.set(null);
  }

  viewGoal(id: string) {
    const goal = this.data()?.goals.find((g) => g.id === id);
    this.goalCurrent.set(goal?.currentValue ?? null);
    this.openModal({ kind: 'goalView', id });
    this.loadHistory('goal', id);
  }

  private loadHistory(kind: string, id: string) {
    this.history.set([]);
    this.strategyApi.history(kind, id).subscribe({
      next: (rows) => {
        const m = this.modal();
        const current = m && (m.kind === 'goalView' ? m.id : 'item' in m ? m.item?.id : null);
        if (current === id) this.history.set(rows);
      },
    });
  }

  historyText(row: HistoryRow) {
    const short = (v: unknown) => {
      if (v === null || v === undefined || v === '') return '—';
      const s = String(v);
      return /^\d{4}-\d{2}-\d{2}T/.test(s) ? new Date(s).toLocaleDateString('ru-RU') : s.slice(0, 60);
    };
    return Object.entries(row.changes ?? {})
      .filter(([k]) => !k.endsWith('Id'))
      .map(([k, [a, b]]) => `${k}: ${short(a)} → ${short(b)}`)
      .join('; ');
  }

  private people() {
    return [{ value: '', label: '—' }, ...(this.data()?.employees ?? []).map((e) => ({ value: e.id, label: `${e.name} (${e.open})` }))];
  }

  private priorityOptions() {
    return this.priorities.map((p) => ({ value: p, label: this.i18n.t(`projects.priority.${p.toLowerCase()}`) }));
  }

  // Forms are described once per opening, so that typing does not rebuild them.
  readonly fields = computed<FormField[]>(() => {
    const m = this.modal();
    return untracked(() => {
      const owner: FormField = { key: 'ownerId', label: 'rec.responsible', type: 'select', options: this.people() };
      const priority: FormField = { key: 'priority', label: 'project.priority', type: 'select', options: this.priorityOptions() };
      const dates: FormField[] = [
        { key: 'startDate', label: 'project.start', type: 'date', required: true },
        { key: 'endDate', label: 'st.end', type: 'date', required: true },
      ];
      switch (m?.kind) {
        case 'strategy':
          return [
            { key: 'title', label: 'st.title', type: 'text', required: true, wide: true },
            { key: 'description', label: 'st.description', type: 'area' },
            { key: 'direction', label: 'st.direction', type: 'text', wide: true },
            { key: 'desiredResult', label: 'st.desired', type: 'area' },
            { key: 'reason', label: 'st.why', type: 'area' },
            { key: 'currentState', label: 'st.current', type: 'area' },
            { key: 'plannedResult', label: 'st.planned', type: 'area' },
            ...dates,
            owner,
            priority,
          ];
        case 'goal':
          return [
            { key: 'title', label: 'st.title', type: 'text', required: true, wide: true },
            { key: 'description', label: 'st.description', type: 'area' },
            { key: 'expectedResult', label: 'project.result', type: 'area' },
            { key: 'metric', label: 'st.metric', type: 'select', options: ['MANUAL', 'REVENUE', 'PROFIT', 'EXPENSES'].map((v) => ({ value: v, label: this.i18n.t(`st.metric.${v}`) })) },
            { key: 'unit', label: 'st.unit', type: 'text' },
            { key: 'startValue', label: 'st.startValue', type: 'number' },
            { key: 'targetValue', label: 'st.targetValue', type: 'number' },
            { key: 'currentValue', label: 'st.currentValue', type: 'number', when: { key: 'metric', values: ['MANUAL'] } },
            { key: 'deadline', label: 'project.deadline', type: 'date' },
            owner,
            priority,
            { key: 'weight', label: 'st.weight', type: 'number' },
            { key: 'kpiIds', label: 'st.linkedKpi', type: 'checks', options: (this.data()?.kpis ?? []).map((k) => ({ value: k.id, label: `${k.name} (${k.employee})` })) },
          ];
        case 'plan':
          return [
            { key: 'title', label: 'st.title', type: 'text', required: true, wide: true },
            { key: 'description', label: 'st.description', type: 'area' },
            ...dates,
            owner,
            priority,
            { key: 'status', label: 'project.status', type: 'select', options: ['ACTIVE', 'COMPLETED', 'CANCELLED'].map((v) => ({ value: v, label: this.i18n.t(`project.st.${v}`) })) },
            { key: 'goalIds', label: 'st.goals', type: 'checks', required: true, options: (this.data()?.goals ?? []).map((g) => ({ value: g.id, label: g.title })) },
          ];
        case 'project':
          return [
            { key: 'startDate', label: 'project.start', type: 'date', required: true },
            { key: 'deadline', label: 'project.deadline', type: 'date', required: true },
            { key: 'planId', label: 'st.plan', type: 'select', options: [{ value: '', label: '—' }, ...(this.data()?.plans ?? []).map((p) => ({ value: p.id, label: p.title }))] },
            {
              key: 'dependsOnId',
              label: 'st.dependsOn',
              type: 'select',
              options: [{ value: '', label: '—' }, ...this.projects().filter((p) => p.id !== m.item.id).map((p) => ({ value: p.id, label: p.name }))],
            },
          ];
        default:
          return [];
      }
    });
  });

  readonly initial = computed<FormValue>(() => {
    const m = this.modal();
    return untracked(() => {
      const year = this.data()?.year ?? new Date().getFullYear();
      const s = this.selected();
      const blank = { ownerId: '', priority: 'MEDIUM' };
      switch (m?.kind) {
        case 'strategy':
          return m.item
            ? { ...m.item, ownerId: m.item.ownerId ?? '', startDate: dateInput(m.item.startDate), endDate: dateInput(m.item.endDate) }
            : { ...blank, title: '', startDate: `${year}-01-01`, endDate: `${year}-12-31` };
        case 'goal':
          return m.item
            ? { ...m.item, ownerId: m.item.ownerId ?? '', deadline: dateInput(m.item.deadline), kpiIds: m.item.kpis.map((k) => k.id) }
            : { ...blank, title: '', metric: 'MANUAL', unit: '', weight: 2, deadline: dateInput(s?.endDate), kpiIds: [] };
        case 'plan':
          return m.item
            ? { ...m.item, ownerId: m.item.ownerId ?? '', startDate: dateInput(m.item.startDate), endDate: dateInput(m.item.endDate) }
            : { ...blank, title: '', status: 'ACTIVE', startDate: dateInput(s?.startDate), endDate: dateInput(s?.endDate), goalIds: [] };
        case 'project': {
          const plan = this.data()?.plans.find((p) => p.projects.some((x) => x.id === m.item.id));
          return { startDate: dateInput(m.item.startDate), deadline: dateInput(m.item.deadline), planId: plan?.id ?? '', dependsOnId: m.item.dependsOnId ?? '' };
        }
        default:
          return {};
      }
    });
  });

  save(v: FormValue) {
    const m = this.modal();
    if (!m) return;
    const common = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, orNull(v[k])]));
    const range = { startDate: startOf(v['startDate']), endDate: v['endDate'] ? endOf(v['endDate']) : undefined };
    if (m.kind === 'strategy') {
      const data = {
        ...common(['description', 'direction', 'desiredResult', 'reason', 'currentState', 'plannedResult', 'ownerId']),
        title: v['title'].trim(),
        priority: v['priority'],
        ...range,
      };
      if (m.item) this.submit((force) => this.strategyApi.update('strategies', m.item!.id, { ...data, force }));
      else this.createStrategy(data);
    } else if (m.kind === 'goal') {
      const data = {
        ...common(['description', 'expectedResult', 'unit', 'startValue', 'targetValue', 'ownerId']),
        ...(v['metric'] === 'MANUAL' ? common(['currentValue']) : {}),
        title: v['title'].trim(),
        metric: v['metric'],
        priority: v['priority'],
        weight: v['weight'] ? Math.min(10, Math.max(1, Math.round(v['weight']))) : undefined,
        deadline: v['deadline'] ? endOf(v['deadline']) : null,
        kpiIds: v['kpiIds'],
      };
      this.submit(() => (m.item ? this.strategyApi.update('goals', m.item.id, data) : this.strategyApi.create('goals', { ...data, strategyId: this.selected()?.id })));
    } else if (m.kind === 'plan') {
      const data = { ...common(['description', 'ownerId']), title: v['title'].trim(), priority: v['priority'], goalIds: v['goalIds'], ...range };
      this.submit((force) => (m.item ? this.strategyApi.update('plans', m.item.id, { ...data, status: v['status'], force }) : this.strategyApi.create('plans', data)));
    } else if (m.kind === 'project') {
      const before = this.initial();
      const moved = v['startDate'] !== before['startDate'] || v['deadline'] !== before['deadline'];
      const data = {
        planId: orNull(v['planId']),
        dependsOnId: orNull(v['dependsOnId']),
        ...(moved ? { startDate: startOf(v['startDate']), deadline: endOf(v['deadline']) } : {}),
      };
      this.submit((force, shiftTasks) => this.strategyApi.update('projects', m.item.id, { ...data, force, shiftTasks }), moved);
    }
  }

  private createStrategy(data: object) {
    const goals = this.draftGoals().filter((g) => g.on);
    this.saving.set(true);
    this.formError.set('');
    this.strategyApi.create<{ id: string }>('strategies', data).subscribe({
      next: async (s) => {
        // The goals come from the owner's own sentence and were ticked in the form.
        let lost = '';
        for (const { on: _on, ...g } of goals) {
          try {
            await new Promise<void>((ok, bad) => this.strategyApi.create('goals', { ...g, strategyId: s.id }).subscribe({ next: () => ok(), error: bad }));
          } catch (err) {
            lost = this.message(err);
          }
        }
        this.wanted.set(s.id);
        this.close();
        this.load();
        if (lost) this.failed.set(lost);
      },
      error: (err) => this.refused(err),
    });
  }

  draft() {
    const text = this.draftText().trim();
    if (text.length < 3 || this.saving()) return;
    this.saving.set(true);
    this.formError.set('');
    this.strategyApi.draft(text).subscribe({
      next: (d) => {
        this.saving.set(false);
        this.form()?.patch({
          title: d.title,
          description: d.description,
          desiredResult: d.desiredResult,
          currentState: d.currentState,
          startDate: dateInput(d.startDate),
          endDate: dateInput(d.endDate),
        });
        this.draftGoals.set(d.goals.map((g) => ({ ...g, on: true })));
      },
      error: (err) => this.refused(err),
    });
  }

  async draftFile(event: Event) {
    const element = event.target as HTMLInputElement;
    const file = element.files?.[0];
    element.value = '';
    if (!file) return;
    const text = /\.(txt|md)$/i.test(file.name) && file.size <= 80_000 ? (await file.text()).trim() : '';
    if (!text || text.length > 20_000) {
      this.formError.set(this.i18n.t('st.fileError'));
      return;
    }
    this.draftText.set(text);
    this.draft();
  }

  toggleDraftGoal(index: number) {
    this.draftGoals.update((list) => list.map((g, i) => (i === index ? { ...g, on: !g.on } : g)));
  }

  // ─── Strategy menu ───────────────────────────────────────────────────────────

  archive(s: StrategyItem) {
    this.act((force) => this.strategyApi.update('strategies', s.id, { status: 'ARCHIVED', force }));
  }

  restore(id: string) {
    this.act(() => this.strategyApi.update('strategies', id, { status: 'ACTIVE' }));
  }

  makeMain(s: StrategyItem) {
    this.act(() => this.strategyApi.update('strategies', s.id, { isMain: true }));
  }

  duplicate(s: StrategyItem) {
    this.act(() => this.strategyApi.duplicate(s.id));
  }

  setPriority(s: StrategyItem, priority: string) {
    this.act(() => this.strategyApi.update('strategies', s.id, { priority }));
  }

  setOwner(s: StrategyItem, ownerId: string) {
    this.act(() => this.strategyApi.update('strategies', s.id, { ownerId: ownerId || null }));
  }

  removeStrategy(s: StrategyItem) {
    if (!confirm(this.i18n.t('st.confirmDelete', { name: s.title }))) return;
    this.act((force) => this.strategyApi.remove('strategies', s.id, force));
  }

  removeGoal(g: GoalItem) {
    if (!confirm(this.i18n.t('st.confirmDelete', { name: g.title }))) return;
    this.strategyApi.remove('goals', g.id).subscribe({ next: () => this.done(), error: (err) => this.formError.set(this.refusalText(err)) });
  }

  removePlan(p: PlanItem) {
    if (!confirm(this.i18n.t('st.confirmDelete', { name: p.title }))) return;
    this.act((force) => this.strategyApi.remove('plans', p.id, force));
  }

  linkGoal(id: string) {
    const s = this.selected();
    if (s) this.act(() => this.strategyApi.update('goals', id, { strategyId: s.id }));
  }

  saveCurrent(g: GoalItem) {
    this.submit(() => this.strategyApi.update('goals', g.id, { currentValue: this.goalCurrent() }), false, true);
  }

  // ─── Roadmap ─────────────────────────────────────────────────────────────────

  changeDates(c: DateChange) {
    const iso = { start: c.start.toISOString(), end: c.end.toISOString() };
    if (c.kind === 'plan') this.act((force) => this.strategyApi.update('plans', c.id, { startDate: iso.start, endDate: iso.end, force }));
    else this.act((force, shiftTasks) => this.strategyApi.update('projects', c.id, { startDate: iso.start, deadline: iso.end, force, shiftTasks }), true);
  }

  move(e: { kind: 'plan' | 'project'; planId: string; id: string; by: -1 | 1 }) {
    const plans = this.data()?.plans ?? [];
    const list: { id: string }[] = e.kind === 'plan' ? plans : (plans.find((p) => p.id === e.planId)?.projects ?? []);
    const i = list.findIndex((x) => x.id === e.id);
    const j = i + e.by;
    if (i < 0 || j < 0 || j >= list.length) return;
    const order = list.map((x) => x.id);
    [order[i], order[j]] = [order[j], order[i]];
    const kind = e.kind === 'plan' ? 'plans' : 'projects';
    // Positions are written for the whole list: older rows may share the same number.
    const run = (k: number) => {
      if (k === order.length) return this.load();
      this.strategyApi.update(kind, order[k], { sortOrder: k }).subscribe({ next: () => run(k + 1), error: (err) => this.failed.set(this.message(err)) });
    };
    run(0);
  }

  openAddProject(plan: PlanItem) {
    this.newProject.set('');
    this.existingProject.set('');
    this.newDeadline.set(dateInput(plan.endDate));
    this.openModal({ kind: 'addProject', plan });
  }

  addProject(plan: PlanItem) {
    const companyId = this.company.companyId();
    if (!companyId) return;
    const existing = this.existingProject();
    if (existing) return this.submit((force) => this.strategyApi.update('projects', existing, { planId: plan.id, force }));
    const name = this.newProject().trim();
    if (!name || !this.newDeadline()) return;
    const start = new Date(Math.max(Date.now(), +new Date(plan.startDate)));
    this.submit(() => this.api.createProject(companyId, { name, deadline: endOf(this.newDeadline()), startDate: start.toISOString(), planId: plan.id }));
  }

  // ─── Tasks from recommendations ──────────────────────────────────────────────

  openTasks(keys?: string[]) {
    const s = this.selected();
    if (!s) return;
    this.proposals.set(null);
    this.openModal({ kind: 'tasks' });
    this.strategyApi.proposeTasks(s.id, keys).subscribe({
      next: (list) => this.proposals.set(list.map((p) => ({ ...p, on: true, day: dateInput(p.deadline) }))),
      error: (err) => {
        this.proposals.set([]);
        this.formError.set(this.message(err));
      },
    });
  }

  patchProposal(key: string, change: Partial<TaskProposal & { on: boolean; day: string }>) {
    this.proposals.update((list) => list?.map((p) => (p.key === key ? { ...p, ...change } : p)) ?? null);
  }

  createTasks() {
    const chosen = (this.proposals() ?? []).filter((p) => p.on && p.title.trim().length >= 3 && p.day);
    if (!chosen.length) return;
    this.submit(() => this.strategyApi.createTasks(chosen.map((p) => ({ projectId: p.projectId, title: p.title.trim(), employeeId: p.employeeId || null, deadline: endOf(p.day) }))));
  }

  // ─── Finance plan ────────────────────────────────────────────────────────────

  openFinancePlan() {
    const k = this.data()?.kpi;
    if (!k) return;
    this.planCurrency.set(k.currency ?? 'TJS');
    this.planMonths.set(k.months.map((m) => ({ month: m.month, revenue: m.plan?.revenue ?? null, expenses: m.plan?.expenses ?? null })));
    this.openModal({ kind: 'financePlan' });
  }

  patchMonth(month: string, key: 'revenue' | 'expenses', value: number | null) {
    this.planMonths.update((list) => list.map((m) => (m.month === month ? { ...m, [key]: value } : m)));
  }

  saveFinancePlan() {
    const months = this.planMonths().filter((m) => m.revenue !== null && m.expenses !== null) as { month: string; revenue: number; expenses: number }[];
    if (!months.length) return;
    this.submit(() => this.strategyApi.saveFinancePlan(months.map((m) => ({ ...m, currency: this.planCurrency() }))));
  }

  // ─── Saving ──────────────────────────────────────────────────────────────────

  /** Saves from a modal. A 409 with impacts asks the owner before the same request is forced. */
  private submit(request: (force: boolean, shiftTasks: boolean) => Observable<unknown>, canShift = false, keepOpen = false, force = false, shift = false) {
    this.saving.set(true);
    this.formError.set('');
    request(force, shift).subscribe({
      next: () => (keepOpen ? this.reload() : this.done()),
      error: (err) => {
        if (!force && err.status === 409 && err.error?.impacts) {
          this.saving.set(false);
          this.confirm.set({ impacts: err.error.impacts, canShift, retry: (s) => this.submit(request, canShift, keepOpen, true, s) });
        } else this.refused(err);
      },
    });
  }

  /** The same for actions outside of a modal: the error is shown on the page. */
  private act(request: (force: boolean, shiftTasks: boolean) => Observable<unknown>, canShift = false, force = false, shift = false) {
    this.menuId.set(null);
    this.failed.set('');
    request(force, shift).subscribe({
      next: () => this.done(),
      error: (err) => {
        if (!force && err.status === 409 && err.error?.impacts) {
          this.confirm.set({ impacts: err.error.impacts, canShift, retry: (s) => this.act(request, canShift, true, s) });
        } else {
          this.failed.set(this.message(err));
          this.load();
        }
      },
    });
  }

  accept(shiftTasks: boolean) {
    const c = this.confirm();
    this.confirm.set(null);
    c?.retry(shiftTasks);
  }

  refuse() {
    this.confirm.set(null);
    // A dragged bar returns to where it was.
    this.load();
  }

  private reload() {
    this.saving.set(false);
    this.load();
    const g = this.goal();
    if (g) this.loadHistory('goal', g.id);
  }

  private done() {
    this.close();
    this.load();
  }

  private refused(err: any) {
    this.saving.set(false);
    this.formError.set(this.refusalText(err));
  }

  private refusalText(err: any) {
    const impacts: Impact[] | undefined = err.error?.impacts;
    return impacts ? `${this.i18n.t('st.affected')}: ${impacts.map((i) => i.name).join(', ')}` : this.message(err);
  }

  private message(err: any): string {
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? this.i18n.t('finance.error'));
  }
}
