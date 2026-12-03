import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { JourneyApi, Organization } from '../../core/services/journey-api.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-company',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe],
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
        @if (org(); as o) {
          @if (o.profile; as p) {
            <div class="glass-card space-y-1 p-5 text-sm">
              <h3 class="mb-2 font-bold">{{ 'prop.profile' | t }}</h3>
              @if (p.products) { <p><span class="text-[#6d6f76]">{{ 'prop.p.products' | t }}:</span> {{ p.products }}</p> }
              @if (p.geography) { <p><span class="text-[#6d6f76]">{{ 'prop.p.geography' | t }}:</span> {{ p.geography }}</p> }
              @if (p.directions) { <p><span class="text-[#6d6f76]">{{ 'prop.p.directions' | t }}:</span> {{ p.directions }}</p> }
              @if (p.audience) { <p><span class="text-[#6d6f76]">{{ 'prop.p.audience' | t }}:</span> {{ p.audience }}</p> }
            </div>
          }
          @if (o.positions.length) {
            <div class="glass-card p-5">
              <h3 class="mb-2 font-bold">{{ 'prop.positions' | t }}</h3>
              @for (x of o.positions; track x.id) {
                <div class="border-b py-2 text-sm">
                  @if (editing() === x.id) {
                    <div class="space-y-2">
                      <input class="input-field" maxlength="120" [(ngModel)]="title" />
                      <textarea class="input-field" rows="2" maxlength="1000" [(ngModel)]="duties"></textarea>
                      <select class="input-field" [(ngModel)]="person">
                        <option [ngValue]="null">{{ 'prop.vacant' | t }}</option>
                        @for (e of employees(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }
                      </select>
                      <div class="flex gap-2">
                        <button type="button" class="btn-primary !py-2" [disabled]="!title.trim()" (click)="save(x.id)">{{ 'chat.save' | t }}</button>
                        <button type="button" class="btn-secondary" (click)="editing.set(null)">{{ 'prop.cancel' | t }}</button>
                        <button type="button" class="btn-secondary !text-red-600" (click)="remove(x.id)">{{ 'chat.delete' | t }}</button>
                      </div>
                    </div>
                  } @else {
                    <button type="button" class="flex w-full justify-between gap-3 text-left" (click)="edit(x)">
                      <span><b>{{ x.title }}</b><br /><span class="text-xs text-[#6d6f76]">{{ dep(o, x.departmentId) }} {{ x.responsibilities }}</span></span>
                      <span class="text-xs">{{ x.employee ? x.employee.firstName + ' ' + x.employee.lastName : ('prop.vacant' | t) }}</span>
                    </button>
                  }
                </div>
              }
            </div>
          }
          @if (o.kpis.length) {
            <div class="glass-card p-5">
              <h3 class="mb-2 font-bold">KPI</h3>
              @for (k of o.kpis; track k.id) {
                <p class="flex justify-between gap-3 border-b py-2 text-sm">
                  <span>{{ k.name }} <span class="text-xs text-[#6d6f76]">{{ dep(o, k.departmentId) }}{{ pos(o, k.positionId) }}</span></span>
                  <b>{{ k.target === null ? ('prop.noTarget' | t) : k.target + ' ' + (k.unit ?? '') }}</b>
                </p>
              }
            </div>
          }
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

  private journey = inject(JourneyApi);
  readonly company = signal<any>(null);
  readonly org = signal<Organization | null>(null);
  readonly employees = signal<any[]>([]);
  readonly editing = signal<string | null>(null);
  title = '';
  duties = '';
  person: string | null = null;

  dep(o: Organization, id: string | null) {
    return o.departments.find((d) => d.id === id)?.name ?? '';
  }

  pos(o: Organization, id: string | null) {
    return o.positions.find((p) => p.id === id)?.title ?? '';
  }

  edit(x: Organization['positions'][number]) {
    this.title = x.title;
    this.duties = x.responsibilities ?? '';
    this.person = x.employee?.id ?? null;
    this.editing.set(x.id);
  }

  save(id: string) {
    const companyId = this.company().id;
    this.journey.updatePosition(companyId, id, { title: this.title.trim(), responsibilities: this.duties, employeeId: this.person }).subscribe({
      next: (o) => {
        this.org.set(o);
        this.editing.set(null);
      },
    });
  }

  remove(id: string) {
    this.journey.removePosition(this.company().id, id).subscribe({
      next: (o) => {
        this.org.set(o);
        this.editing.set(null);
      },
    });
  }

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
      next: (id) => {
        this.api.getCompany(id).subscribe({ next: (c) => this.company.set(c) });
        this.journey.organization(id).subscribe({ next: (o) => this.org.set(o) });
        this.api.getEmployees(id).subscribe({ next: (e) => this.employees.set(e) });
      },
    });
  }
}
