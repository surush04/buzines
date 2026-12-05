import { Component, OnInit, ViewEncapsulation, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent, type IconName } from '../../shared/components/icon/icon.component';
import { CompanyStore, TABS, Tab } from './company-store';
import { CompanyFormsComponent } from './company-forms.component';
import { OverviewTabComponent } from './overview-tab.component';
import { OrgChartComponent } from './org-chart.component';
import { DepartmentsTabComponent } from './departments-tab.component';
import { RolesTabComponent } from './roles-tab.component';
import { RegulationsTabComponent } from './regulations-tab.component';
import { KnowledgeTabComponent } from './knowledge-tab.component';
import { EmployeePanelComponent } from './employee-panel.component';
import { APP_LANGS, translations } from '../../core/i18n/translations';
import { companyTexts } from '../../core/i18n/company.i18n';

// The section's texts load with this lazy page, not with the main bundle.
for (const lang of APP_LANGS) Object.assign(translations[lang], companyTexts[lang]);

const ICONS: Record<Tab, IconName> = {
  overview: 'building',
  org: 'org',
  departments: 'layers',
  roles: 'users',
  regulations: 'clipboard',
  knowledge: 'brain',
};

/** The "Company" section: the single source of truth about how the business is built. */
@Component({
  selector: 'app-company',
  standalone: true,
  imports: [
    TranslatePipe,
    IconComponent,
    CompanyFormsComponent,
    OverviewTabComponent,
    OrgChartComponent,
    DepartmentsTabComponent,
    RolesTabComponent,
    RegulationsTabComponent,
    KnowledgeTabComponent,
    EmployeePanelComponent,
  ],
  providers: [CompanyStore],
  encapsulation: ViewEncapsulation.None,
  styleUrl: './company.component.scss',
  template: `
    <div class="co">
      <header class="co-head">
        <div>
          <h1>{{ 'co.title' | t }}</h1>
          <p class="muted">{{ 'co.lead' | t }}</p>
        </div>
      </header>

      <nav class="co-tabs" role="tablist">
        @for (t of tabs; track t) {
          <button type="button" role="tab" [class.on]="store.tab() === t" [attr.aria-selected]="store.tab() === t" (click)="go(t)">
            <app-icon [name]="icons[t]" />{{ 'co.tab.' + t | t }}
          </button>
        }
      </nav>

      @if (store.error() && !store.form()) { <p class="co-error" role="alert">{{ store.error() }}</p> }

      @if (store.companyId()) {
        @switch (store.tab()) {
          @case ('overview') { <app-co-overview /> }
          @case ('org') { <app-co-org-chart /> }
          @case ('departments') { <app-co-departments /> }
          @case ('roles') { <app-co-roles /> }
          @case ('regulations') { <app-co-regulations /> }
          @case ('knowledge') { <app-co-knowledge /> }
        }
      }

      <app-co-employee-panel />
      <app-co-forms />
      @if (store.toast()) { <div class="co-toast" role="status">{{ store.toast() }}</div> }
    </div>
  `,
})
export class CompanyComponent implements OnInit {
  readonly store = inject(CompanyStore);
  private context = inject(CompanyContextService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly tabs = TABS;
  readonly icons = ICONS;

  ngOnInit() {
    const tab = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
    if (tab && TABS.includes(tab)) this.store.tab.set(tab);
    this.context.ensureCompany().subscribe({
      next: (id) => {
        this.store.companyId.set(id);
        this.store.load();
      },
    });
  }

  go(tab: Tab) {
    this.store.tab.set(tab);
    this.router.navigate([], { queryParams: { tab }, replaceUrl: true });
  }
}
