import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-company',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  template: `
    @if (company(); as c) {
      <div class="animate-fade-in space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-xl font-extrabold">{{ c.name }}</h2>
          <a routerLink="/settings" class="btn-secondary !text-xs">{{ 'company.edit' | t }}</a>
        </div>
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          @for (fact of facts(); track fact.label) {
            <div class="glass-card p-4">
              <p class="text-xs text-[#6d6f76]">{{ fact.label }}</p>
              <p class="mt-1 font-bold">{{ fact.value }}</p>
            </div>
          }
        </div>
        @if (c.description) {
          <div class="glass-card p-5">
            <h3 class="mb-2 font-bold">{{ 'company.about' | t }}</h3>
            <p class="whitespace-pre-line text-sm">{{ c.description }}</p>
          </div>
        }
        @if (c.departments?.length) {
          <div class="glass-card p-5">
            <h3 class="mb-2 font-bold">{{ 'company.departments' | t }}</h3>
            @for (d of c.departments; track d.id) {
              <p class="flex justify-between py-1 text-sm"><span>{{ d.name }}</span><b>{{ d._count?.employees ?? 0 }}</b></p>
            }
          </div>
        }
      </div>
    }
  `,
})
export class CompanyComponent implements OnInit {
  private api = inject(ApiService);
  private companyContext = inject(CompanyContextService);
  private i18n = inject(TranslationService);

  readonly company = signal<any>(null);

  readonly facts = computed(() => {
    const c = this.company();
    if (!c) return [];
    const hours = c.settings ? `${c.settings.workingHoursStart}–${c.settings.workingHoursEnd}` : '—';
    return [
      { label: this.i18n.t('company.industry'), value: c.industry || '—' },
      { label: this.i18n.t('company.type'), value: c.businessType || '—' },
      { label: this.i18n.t('company.team'), value: c.teamSize ?? '—' },
      { label: this.i18n.t('company.hours'), value: hours },
    ];
  });

  ngOnInit() {
    this.companyContext.ensureCompany().subscribe({
      next: (id) => this.api.getCompany(id).subscribe({ next: (c) => this.company.set(c) }),
    });
  }
}
