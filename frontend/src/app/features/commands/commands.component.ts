import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService, HomeData, HomeProject, Overview } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { AlertListComponent } from '../../shared/components/alert-list/alert-list.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { CeoChatComponent } from './ceo-chat.component';
import { FinanceCardsComponent } from './finance-cards.component';
import { CardTone, STATUS_TONE, projectIcon } from './project-card';
import { ProjectFormComponent } from './project-form.component';

type ProjectFilter = 'page' | 'chat' | 'archive';

const REFRESH_MS = 60_000;

@Component({
  selector: 'app-commands',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink, TranslatePipe, AlertListComponent, IconComponent, FinanceCardsComponent, CeoChatComponent, ProjectFormComponent],
  templateUrl: './commands.component.html',
  styleUrl: './commands.component.scss',
  host: {
    '(document:keydown.escape)': 'menuId.set(null); bellOpen.set(false); selectedId.set(null); creating.set(false)',
    '(window:focus)': 'load()',
  },
})
export class CommandsComponent implements OnInit {
  private api = inject(ApiService);
  private companyContext = inject(CompanyContextService);
  private auth = inject(AuthService);
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  readonly i18n = inject(TranslationService);

  readonly data = signal<HomeData | null>(null);
  readonly period = signal<Overview['period']>('month');
  readonly error = signal('');
  readonly notice = signal('');
  /** The last refresh failed: what is on screen may be out of date. */
  readonly stale = signal(false);
  readonly now = signal(new Date());

  readonly menuId = signal<string | null>(null);
  readonly bellOpen = signal(false);
  readonly selectedId = signal<string | null>(null);
  readonly deletingTaskId = signal<string | null>(null);
  readonly creating = signal(false);
  readonly breaking = signal(false);
  readonly filters: ProjectFilter[] = ['page', 'chat', 'archive'];
  readonly filter = signal<ProjectFilter>('page');
  readonly statuses = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED', 'ARCHIVED'];

  readonly icon = projectIcon;
  readonly tone = (p: HomeProject): CardTone => STATUS_TONE[p.status];

  readonly userName = computed(() => this.auth.user()?.firstName ?? '');
  readonly projects = computed(() => this.data()?.projects ?? []);
  readonly urgent = computed(() => (this.data()?.alerts ?? []).some((a) => a.severity !== 'low'));

  /** Projects of the chosen tab; pinned ones first, then those that need attention. */
  readonly cards = computed(() => {
    const rank = (p: HomeProject) => (p.pinned ? 0 : p.status === 'attention' ? 1 : p.status === 'done' ? 3 : 2);
    return this.inFilter(this.filter()).sort((a, b) => rank(a) - rank(b));
  });

  readonly hiddenCount = computed(() => this.count('chat'));
  readonly selected = computed(() => this.projects().find((p) => p.id === this.selectedId()) ?? null);
  readonly recommendation = computed(() => this.data()?.recommendations[0] ?? null);

  readonly greeting = computed(() => {
    const hour = this.data()?.greeting.hour ?? new Date().getHours();
    return this.i18n.t(`greet.${hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'day' : 'evening'}`);
  });

  /** Built from company data only; parts without data are left out. */
  readonly summary = computed(() => {
    const g = this.data()?.greeting;
    if (!g) return '';
    const t = (key: string, params?: Record<string, string | number>) => this.i18n.t(`greet.${key}`, params);
    const parts = [g.active ? t('active', { count: g.active }) : t('noProjects')];
    if (g.attention) parts.push(t('attention', { count: g.attention }));
    const change = (key: string, value: number | null) => {
      if (value === null) return;
      const percent = Math.abs(Math.round(value));
      if (percent) parts.push(t(`${key}${value > 0 ? 'Up' : 'Down'}`, { percent }));
    };
    change('revenue', g.revenueChange);
    change('expenses', g.expensesChange);
    if (!g.hasFinance) parts.push(t('noFinance'));
    return parts.join(' ');
  });

  ngOnInit() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      const id = q.get('project');
      if (id) this.selectedId.set(id);
    });
    this.companyContext.ensureCompany().subscribe({ next: () => this.load(), error: () => this.stale.set(true) });
    const refresh = setInterval(() => this.load(), REFRESH_MS);
    const clock = setInterval(() => this.now.set(new Date()), 20_000);
    this.destroyRef.onDestroy(() => {
      clearInterval(refresh);
      clearInterval(clock);
    });
  }

  load() {
    const id = this.companyContext.companyId();
    if (!id) return;
    const period = this.period();
    this.api.getHome(id, period).subscribe({
      next: (data) => {
        if (period !== this.period()) return;
        this.data.set(data);
        this.stale.set(false);
      },
      error: () => this.stale.set(true),
    });
  }

  selectPeriod(period: Overview['period']) {
    this.period.set(period);
    this.load();
  }

  clockZone() {
    return this.data()?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  dateText() {
    return new Intl.DateTimeFormat(this.i18n.lang() === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: this.clockZone() })
      .format(this.now())
      .replace(/ г\.$/, '');
  }

  timeText() {
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: this.clockZone() }).format(this.now());
  }

  togglePin(p: HomeProject) {
    const id = this.companyContext.companyId();
    if (id) this.run(this.api.setProjectPin(id, p.id, !p.pinned));
  }

  toggleVisibility(p: HomeProject) {
    const id = this.companyContext.companyId();
    if (id) this.run(this.api.updateProject(id, p.id, { showOnPage: !p.showOnPage }));
  }

  count(filter: ProjectFilter) {
    return this.inFilter(filter).length;
  }

  onCreated(projectId: string) {
    this.creating.set(false);
    this.filter.set('page');
    this.load();
    this.breakDown(projectId);
  }

  /** Lets the AI split the project into tasks and assign them. */
  breakDown(projectId: string) {
    this.breaking.set(true);
    this.error.set('');
    this.api.breakdownProject(projectId).subscribe({
      next: () => {
        this.breaking.set(false);
        this.load();
      },
      error: (err) => {
        this.breaking.set(false);
        this.fail(err);
      },
    });
  }

  private inFilter(filter: ProjectFilter) {
    return this.projects().filter((p) => {
      const shelved = p.status === 'archived' || p.status === 'cancelled';
      if (filter === 'archive') return shelved;
      return !shelved && p.showOnPage === (filter === 'page');
    });
  }

  setStatus(p: HomeProject, status: string) {
    const id = this.companyContext.companyId();
    if (id) this.run(this.api.updateProject(id, p.id, { status }));
  }

  remind() {
    const id = this.companyContext.companyId();
    if (!id) return;
    this.notice.set('');
    this.api.followUpDirectives(id).subscribe({
      next: (res: any) => this.notice.set(this.i18n.t('commands.followUpResult', { count: res.followedUp ?? 0 })),
      error: (err) => this.fail(err),
    });
  }

  deleteTask(taskId: string) {
    const id = this.companyContext.companyId();
    if (!id || !confirm(this.i18n.t('commands.confirmDeleteTask'))) return;
    this.deletingTaskId.set(taskId);
    this.api.deleteTask(taskId, id).subscribe({
      next: () => {
        this.deletingTaskId.set(null);
        this.load();
      },
      error: (err) => {
        this.deletingTaskId.set(null);
        this.fail(err);
      },
    });
  }

  openRecommended(projectId: string | null) {
    if (projectId) this.selectedId.set(projectId);
  }

  taskTone(status: string): CardTone {
    if (status === 'COMPLETED') return 'green';
    if (status === 'OVERDUE' || status === 'BLOCKED' || status === 'REJECTED') return 'red';
    return status === 'IN_PROGRESS' ? 'gold' : 'blue';
  }

  private run(request: ReturnType<ApiService['updateProject']>) {
    this.error.set('');
    request.subscribe({ next: () => this.load(), error: (err) => this.fail(err) });
  }

  private fail(err: any) {
    const msg = err.error?.message;
    this.error.set(Array.isArray(msg) ? msg.join(', ') : (msg ?? this.i18n.t('finance.error')));
  }
}
