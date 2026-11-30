import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { IconComponent, IconName } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { CeoBrainComponent } from './ceo-brain.component';

interface Stream {
  key: string;
  icon: IconName;
  path: string;
  tab?: string;
}

interface BrainData {
  projects: any[];
  finance: any[];
  kpis: any[];
  employees: any[];
  integrations: any[];
  paused: boolean;
}

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

@Component({
  selector: 'app-brain-hero',
  standalone: true,
  imports: [RouterLink, TranslatePipe, IconComponent, CeoBrainComponent],
  templateUrl: './brain-hero.component.html',
  styleUrl: './brain-hero.component.scss',
})
export class BrainHeroComponent implements OnInit {
  private api = inject(ApiService);
  private companyContext = inject(CompanyContextService);

  readonly streams: Stream[] = [
    { key: 'crm', icon: 'bars', path: '/os', tab: 'integrations' },
    { key: 'tasks', icon: 'checkSquare', path: '/commands' },
    { key: 'finance', icon: 'layers', path: '/finance' },
    { key: 'team', icon: 'users', path: '/employees' },
    { key: 'marketing', icon: 'megaphone', path: '/ai-manager' },
    { key: 'docs', icon: 'report', path: '/os', tab: 'memory' },
    { key: 'meetings', icon: 'video', path: '/calendar' },
  ];

  readonly data = signal<BrainData | null>(null);

  /** Every figure is computed from company data; null means there is nothing to measure yet. */
  readonly metrics = computed(() => {
    const d = this.data();
    const projects = (d?.projects ?? []).filter((p) => p.status !== 'CANCELLED');
    const tasks = projects.flatMap((p) => p.tasks ?? []).filter((t) => t.status !== 'CANCELLED');
    const share = (part: number, total: number) => (total ? (part / total) * 100 : null);

    const kpi = average(
      (d?.kpis ?? [])
        .filter((k) => k.planValue > 0 && k.factValue != null)
        .map((k) => Math.min(100, Math.max(0, (k.factValue / k.planValue) * 100))),
    );
    const done = share(tasks.filter((t) => t.status === 'COMPLETED').length, tasks.length);
    const onTrack = share(tasks.filter((t) => t.status !== 'OVERDUE' && t.status !== 'BLOCKED').length, tasks.length);
    const sources = d
      ? [d.projects.length, d.finance.length, d.kpis.length, d.employees.length, d.integrations.filter((i) => i.isActive).length]
      : [];

    const list: { key: string; icon: IconName; value: number | null }[] = [
      { key: 'goals', icon: 'target', value: average(projects.map((p) => p.progress ?? 0)) },
      { key: 'results', icon: 'bars', value: kpi ?? done },
      { key: 'processes', icon: 'bolt', value: onTrack },
      { key: 'data', icon: 'coins', value: share(sources.filter(Boolean).length, sources.length) },
    ];
    return list.map((m) => ({ ...m, value: m.value === null ? null : Math.round(Math.min(100, Math.max(0, m.value))) }));
  });

  readonly overall = computed(() => {
    const total = average(this.metrics().map((m) => m.value).filter((v) => v !== null));
    return total === null ? null : Math.round(total);
  });

  ngOnInit() {
    this.companyContext.ensureCompany().subscribe({ next: (id) => this.load(id) });
  }

  private load(id: string) {
    forkJoin({
      projects: this.api.getProjects(id).pipe(catchError(() => of([] as any[]))),
      finance: this.api.getFinance(id).pipe(catchError(() => of([]))),
      employees: this.api.getEmployees(id).pipe(catchError(() => of([] as any[]))),
      integrations: this.api.getIntegrations(id).pipe(catchError(() => of([] as any))),
      board: this.api.getCeoBoard(id).pipe(catchError(() => of(null))),
      center: this.api.getControlCenter(id).pipe(catchError(() => of(null))),
    }).subscribe(({ projects, finance, employees, integrations, board, center }) =>
      this.data.set({
        projects,
        finance,
        employees,
        integrations: Array.isArray(integrations) ? integrations : [],
        kpis: board?.kpis ?? [],
        paused: !!center?.settings?.aiPaused,
      }),
    );
  }
}
