import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { ApiService, FinancePeriod, MarginMethod, Overview } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-finance',
  standalone: true,
  imports: [DecimalPipe, FormsModule, IconComponent, RouterLink, TranslatePipe],
  template: `
    <div class="animate-fade-in space-y-5">
      <div>
        <h2 class="text-xl font-extrabold">{{ 'nav.finance' | t }}</h2>
        <p class="text-sm text-[#6d6f76]">{{ 'finance.subtitle' | t }}</p>
      </div>

      <nav class="flex flex-wrap gap-2">
        @for (v of views; track v) {
          <a routerLink="/finance" [queryParams]="{ view: v }" class="btn-secondary !py-1.5 !text-xs" [class.!bg-ink]="view() === v" [class.!text-white]="view() === v">{{ 'finance.view.' + v | t }}</a>
        }
      </nav>
      @if (view() !== 'all') {
        <div class="glass-card space-y-2 p-5 text-sm">
          @if (view() === 'margin' || view() === 'profit') {
            <label class="flex flex-wrap items-center gap-2 text-xs text-[#6d6f76]">{{ 'finance.methodLabel' | t }}
              <select class="input-field !w-auto !py-1.5" [ngModel]="method()" (ngModelChange)="setMethod($event)">
                @for (m of methods; track m) { <option [value]="m">{{ 'finance.method.' + m | t }}</option> }
              </select>
            </label>
            <p class="text-xs text-[#6d6f76]">{{ 'finance.formula.' + method() | t }}</p>
          }
          @if (view() === 'expenses') {
            @for (c of overview()?.categories ?? []; track c.name) {
              <p class="flex justify-between gap-3"><span>{{ c.name || ('dash.uncategorised' | t) }}</span><b>{{ c.amount | number: '1.0-2' }} {{ overview()?.currency }}</b></p>
            }
          }
          @for (row of rows(); track row.month) {
            <p class="flex justify-between gap-3 border-t border-[#ececef] pt-2 dark:border-white/10"><span>{{ row.month }}</span><b>{{ cell(row) }}</b></p>
          } @empty { <p class="text-[#6d6f76]">{{ 'home.notConnected' | t }}</p> }
        </div>
      }

      <form class="glass-card grid items-end gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5" (ngSubmit)="save()">
        <label class="text-xs text-[#6d6f76]">{{ 'finance.month' | t }}
          <input class="input-field mt-1" type="month" name="month" [(ngModel)]="form.month" required />
        </label>
        <label class="text-xs text-[#6d6f76]">{{ 'home.revenue' | t }}
          <input class="input-field mt-1" type="number" min="0" step="any" name="revenue" [(ngModel)]="form.revenue" required />
        </label>
        <label class="text-xs text-[#6d6f76]">{{ 'home.expenses' | t }}
          <input class="input-field mt-1" type="number" min="0" step="any" name="expenses" [(ngModel)]="form.expenses" required />
        </label>
        <label class="text-xs text-[#6d6f76]">{{ 'finance.currency' | t }}
          <select class="input-field mt-1" name="currency" [(ngModel)]="form.currency">
            <option value="TJS">TJS (сомонӣ)</option>
            <option value="USD">USD ($)</option>
            <option value="RUB">RUB (₽)</option>
          </select>
        </label>
        <button class="btn-primary" type="submit" [disabled]="saving() || !valid()">{{ 'finance.save' | t }}</button>
        <label class="text-xs text-[#6d6f76] lg:col-span-2">{{ 'finance.cogs' | t }}
          <input class="input-field mt-1" type="number" min="0" step="any" name="cogs" [(ngModel)]="form.cogs" />
        </label>
        <label class="text-xs text-[#6d6f76] lg:col-span-2">{{ 'finance.taxes' | t }}
          <input class="input-field mt-1" type="number" min="0" step="any" name="taxes" [(ngModel)]="form.taxes" />
        </label>
        <fieldset class="space-y-2 sm:col-span-2 lg:col-span-5">
          <legend class="mb-2 text-xs text-[#6d6f76]">{{ 'finance.categories' | t }}</legend>
          @for (item of form.expenseItems; track $index) {
            <div class="flex gap-2">
              <input class="input-field" maxlength="60" [name]="'cat' + $index" [(ngModel)]="item.name" [placeholder]="'finance.category' | t" [attr.aria-label]="'finance.category' | t" />
              <input class="input-field !w-40" type="number" min="0" step="any" [name]="'sum' + $index" [(ngModel)]="item.amount" [attr.aria-label]="'finance.amount' | t" />
              <button type="button" class="px-2 text-red-500" [attr.aria-label]="'commands.delete' | t" (click)="form.expenseItems.splice($index, 1)"><app-icon name="trash" /></button>
            </div>
          }
          <button type="button" class="btn-secondary !py-1.5 !text-xs" [disabled]="form.expenseItems.length >= 30" (click)="form.expenseItems.push({ name: '', amount: null })">+ {{ 'finance.addCategory' | t }}</button>
          @if (overSplit()) { <p class="text-sm text-red-600">{{ 'finance.overSplit' | t }}</p> }
        </fieldset>
      </form>
      @if (error()) { <p class="text-sm text-red-600" role="alert">{{ error() }}</p> }

      <div class="glass-card overflow-x-auto p-2">
        <table class="w-full min-w-[560px] text-sm">
          <thead>
            <tr class="text-left text-xs text-[#6d6f76]">
              <th class="p-3 font-semibold">{{ 'finance.month' | t }}</th>
              <th class="p-3 text-right font-semibold">{{ 'home.revenue' | t }}</th>
              <th class="p-3 text-right font-semibold">{{ 'home.expenses' | t }}</th>
              <th class="p-3 text-right font-semibold">{{ 'home.profit' | t }}</th>
              <th class="p-3 text-right font-semibold">{{ 'home.margin' | t }}</th>
              <th class="p-3"></th>
            </tr>
          </thead>
          <tbody class="tabular-nums">
            @for (row of rows(); track row.month) {
              <tr class="border-t border-[#ececef] dark:border-white/10">
                <td class="p-3 font-semibold">
                  <button type="button" class="hover:underline" (click)="edit(row)">{{ row.month }}</button>
                </td>
                <td class="p-3 text-right">{{ row.revenue | number: '1.0-2' }} {{ row.currency }}</td>
                <td class="p-3 text-right">{{ row.expenses | number: '1.0-2' }} {{ row.currency }}</td>
                <td class="p-3 text-right font-semibold" [class.text-red-600]="(row.profit ?? 0) < 0">{{ row.profit == null ? '—' : (row.profit | number: '1.0-2') + ' ' + row.currency }}</td>
                <td class="p-3 text-right">{{ row.margin == null ? '—' : (row.margin | number: '1.0-1') + '%' }}</td>
                <td class="p-3 text-right">
                  <button type="button" class="text-red-500" [attr.aria-label]="'commands.delete' | t" (click)="remove(row.month)">
                    <app-icon name="trash" />
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="p-10 text-center text-[#6d6f76]">{{ 'finance.empty' | t }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class FinanceComponent implements OnInit {
  private api = inject(ApiService);
  private companyContext = inject(CompanyContextService);
  private i18n = inject(TranslationService);

  private periods = signal<FinancePeriod[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');

  readonly rows = computed(() => [...this.periods()].reverse());

  readonly views = ['all', 'revenue', 'profit', 'expenses', 'margin'] as const;
  readonly methods: MarginMethod[] = ['GROSS', 'OPERATING', 'NET'];
  readonly method = signal<MarginMethod>('OPERATING');
  readonly overview = signal<Overview['finance']>(null);
  readonly view = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((q) => this.views.find((v) => v === q.get('view')) ?? 'all')),
    { initialValue: 'all' as const },
  );

  cell(row: FinancePeriod) {
    const view = this.view();
    if (view === 'margin') return row.margin == null ? '—' : `${row.margin.toFixed(1)}%`;
    const value = view === 'all' ? null : row[view];
    return value == null ? '—' : `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${row.currency}`;
  }

  setMethod(method: MarginMethod) {
    const id = this.companyContext.companyId();
    if (!id) return;
    this.error.set('');
    this.api.updateCompanySettings(id, { marginMethod: method }).subscribe({
      next: () => {
        this.method.set(method);
        this.load();
      },
      error: (err) => this.fail(err),
    });
  }

  form: {
    month: string;
    revenue: number | null;
    expenses: number | null;
    currency: string;
    cogs: number | null;
    taxes: number | null;
    expenseItems: { name: string; amount: number | null }[];
  } = this.emptyForm('TJS');

  ngOnInit() {
    this.companyContext.ensureCompany().subscribe({
      next: (id) => {
        this.load(true);
        this.api.getCompany(id).subscribe({ next: (c) => this.method.set(c.settings?.marginMethod ?? 'OPERATING') });
      },
    });
  }

  valid() {
    return !!this.form.month && this.form.revenue !== null && this.form.expenses !== null && !this.overSplit();
  }

  overSplit() {
    return this.filledItems().reduce((sum, i) => sum + i.amount, 0) > (this.form.expenses ?? 0) + 0.005;
  }

  private filledItems() {
    return this.form.expenseItems
      .filter((i) => i.name.trim() && (i.amount ?? 0) > 0)
      .map((i) => ({ name: i.name.trim(), amount: i.amount as number }));
  }

  save() {
    const id = this.companyContext.companyId();
    const { month, revenue, expenses, currency, cogs, taxes } = this.form;
    if (!id || !month || revenue === null || expenses === null) return;
    this.saving.set(true);
    this.error.set('');
    this.api.saveFinance(id, { month, revenue, expenses, currency, cogs: cogs ?? undefined, taxes: taxes ?? undefined, expenseItems: this.filledItems() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.form = this.emptyForm(currency);
        this.load();
      },
      error: (err) => this.fail(err),
    });
  }

  edit(row: FinancePeriod) {
    this.form = {
      month: row.month,
      revenue: row.revenue,
      expenses: row.expenses,
      currency: row.currency,
      cogs: row.cogs ?? null,
      taxes: row.taxes ?? null,
      expenseItems: (row.expenseItems ?? []).map((i) => ({ ...i })),
    };
  }

  remove(month: string) {
    const id = this.companyContext.companyId();
    if (!id || !confirm(this.i18n.t('finance.confirmDelete'))) return;
    this.error.set('');
    this.api.deleteFinance(id, month).subscribe({ next: () => this.load(), error: (err) => this.fail(err) });
  }

  private load(adoptCurrency = false) {
    const id = this.companyContext.companyId();
    if (!id) return;
    this.api.getOverview(id, 'month').subscribe({ next: (o) => this.overview.set(o.finance) });
    this.api.getFinance(id).subscribe({
      next: (list) => {
        this.periods.set(list);
        const last = list.at(-1);
        if (adoptCurrency && last) this.form = { ...this.form, currency: last.currency };
      },
      error: (err) => this.fail(err),
    });
  }

  private fail(err: any) {
    this.saving.set(false);
    const msg = err.error?.message;
    this.error.set(Array.isArray(msg) ? msg.join(', ') : (msg ?? this.i18n.t('finance.error')));
  }

  private emptyForm(currency: string) {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return { month, revenue: null, expenses: null, currency, cogs: null, taxes: null, expenseItems: [] };
  }
}
