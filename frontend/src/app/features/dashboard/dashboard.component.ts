import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, Overview } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { AlertListComponent } from '../../shared/components/alert-list/alert-list.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

type Period = Overview['period'];
type ProjectFilter = 'active' | 'isNew' | 'problem';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink, AlertListComponent, TranslatePipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);
  private companyContext = inject(CompanyContextService);
  readonly i18n = inject(TranslationService);

  readonly periods: Period[] = ['month', 'quarter', 'year'];
  readonly filters: ProjectFilter[] = ['active', 'isNew', 'problem'];
  readonly period = signal<Period>('month');
  readonly filter = signal<ProjectFilter>('active');
  readonly data = signal<Overview | null>(null);
  readonly error = signal('');

  readonly projects = computed(() => (this.data()?.projects.cards ?? []).filter((p) => p[this.filter()]));

  readonly cards = computed(() => {
    const f = this.data()?.finance;
    if (!f) return [];
    return [
      { key: 'revenue', value: f.revenue, money: true, change: f.change?.revenue ?? null },
      { key: 'expenses', value: f.expenses, money: true, change: f.change?.expenses ?? null },
      { key: 'profit', value: f.profit, money: true, change: f.change?.profit ?? null },
      { key: 'margin', value: f.margin, money: false, change: f.change?.margin ?? null },
    ];
  });

  /** Geometry of the revenue and expense bars, in percent of the chart height. */
  readonly bars = computed(() => {
    const series = this.data()?.finance?.series ?? [];
    const max = Math.max(1, ...series.flatMap((s) => [s.revenue, s.expenses]));
    return series.map((s) => ({ ...s, r: (s.revenue / max) * 100, e: (s.expenses / max) * 100 }));
  });

  readonly categories = computed(() => {
    const list = this.data()?.finance?.categories ?? [];
    const total = list.reduce((sum, c) => sum + c.amount, 0) || 1;
    return list.map((c) => ({ ...c, share: (c.amount / total) * 100 }));
  });

  ngOnInit() {
    this.companyContext.ensureCompany().subscribe({ next: () => this.load() });
  }

  select(period: Period) {
    this.period.set(period);
    this.load();
  }

  count(filter: ProjectFilter) {
    const p = this.data()?.projects;
    if (!p) return 0;
    return { active: p.active, isNew: p.fresh, problem: p.problem }[filter];
  }

  private load() {
    const id = this.companyContext.companyId();
    if (!id) return;
    const period = this.period();
    this.error.set('');
    this.api.getOverview(id, period).subscribe({
      next: (data) => {
        // A slower answer for a period that is no longer selected must not win.
        if (period === this.period()) this.data.set(data);
      },
      error: (err) => this.error.set(err.error?.message ?? this.i18n.t('finance.error')),
    });
  }
}
