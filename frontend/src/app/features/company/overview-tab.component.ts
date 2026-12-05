import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { CompanyStore, Tab } from './company-store';

const ABOUT = ['description', 'products', 'audience', 'problem', 'advantage'] as const;
type AboutKey = (typeof ABOUT)[number];

/** "Overview": the company card, its field, what it does and the main counters. */
@Component({
  selector: 'app-co-overview',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslatePipe, IconComponent],
  template: `
    @if (store.overview(); as o) {
      <div class="stack">
        <section class="card">
          <div class="card-head">
            <div class="row">
              <span class="avatar big">
                @if (o.company.logoUrl) { <img [src]="o.company.logoUrl" alt="" /> } @else { {{ o.company.name[0] }} }
              </span>
              <div>
                <h2 style="font-size: 22px">{{ o.company.name }}</h2>
                <p class="muted">{{ o.company.industry || ('co.noIndustry' | t) }}@if (o.company.businessType) { · {{ o.company.businessType }} }</p>
              </div>
            </div>
            @if (store.isOwner()) {
              <button type="button" class="btn primary" (click)="store.open({ kind: 'profile' })"><app-icon name="pencil" />{{ 'co.edit' | t }}</button>
            }
          </div>
          @if (o.company.description) { <p class="pre" style="margin-bottom: 12px">{{ o.company.description }}</p> }
          <dl>
            <dt>{{ 'co.f.founded' | t }}</dt><dd>{{ o.company.foundedAt ? (o.company.foundedAt | date: 'yyyy') : '—' }}</dd>
            <dt>{{ 'co.place' | t }}</dt><dd>{{ place() || '—' }}</dd>
            @if (o.company.address) { <dt>{{ 'co.f.address' | t }}</dt><dd>{{ o.company.address }}</dd> }
            @if (o.company.phone || o.company.email) { <dt>{{ 'co.contacts' | t }}</dt><dd>{{ o.company.phone }} {{ o.company.email }}</dd> }
            @if (o.company.website) { <dt>{{ 'co.f.website' | t }}</dt><dd><a class="ok" [href]="site()" target="_blank" rel="noopener noreferrer">{{ o.company.website }}</a></dd> }
            <dt>{{ 'co.f.currency' | t }}</dt><dd>{{ o.company.currency }} · {{ o.company.timezone }}</dd>
          </dl>
        </section>

        <div class="grid">
          @for (c of counters(); track c.key) {
            <button type="button" class="card" style="text-align: left" (click)="store.tab.set(c.tab)">
              <p class="muted">{{ 'co.count.' + c.key | t }}</p>
              <p style="margin-top: 4px; font-size: 28px; font-weight: 700">{{ c.value }}</p>
              <p class="small muted">{{ 'co.open' | t }} →</p>
            </button>
          }
        </div>

        <section class="card">
          <div class="card-head">
            <h2>{{ 'co.field' | t }}</h2>
            @if (store.isOwner()) { <button type="button" class="btn" (click)="store.open({ kind: 'profile' })">{{ 'co.change' | t }}</button> }
          </div>
          <p>{{ o.company.industry || ('co.noIndustry' | t) }}</p>
          <p class="muted small" style="margin-top: 6px">{{ 'co.fieldHint' | t }}</p>
        </section>

        <section class="card">
          <div class="card-head">
            <h2>{{ 'co.about' | t }}</h2>
            @if (store.isOwner() && !editing()) { <button type="button" class="btn" (click)="startEdit()"><app-icon name="pencil" />{{ 'co.edit' | t }}</button> }
          </div>
          @if (editing()) {
            @for (k of about; track k) {
              <label class="field"><span>{{ 'co.about.' + k | t }}</span><textarea rows="3" maxlength="4000" [(ngModel)]="draft[k]"></textarea></label>
            }
            <div class="row">
              <button type="button" class="btn primary" [disabled]="busy()" (click)="save()">{{ 'co.save' | t }}</button>
              <button type="button" class="btn" (click)="editing.set(false)">{{ 'co.cancelChanges' | t }}</button>
            </div>
          } @else {
            <dl>
              @for (k of about; track k) {
                <dt>{{ 'co.about.' + k | t }}</dt><dd class="pre">{{ value(k) || '—' }}</dd>
              }
            </dl>
          }
        </section>

        @if (o.insights.length) {
          <section class="card">
            <div class="card-head"><h2><app-icon name="brain" /> {{ 'co.insights' | t }}</h2></div>
            <ul class="list">
              @for (i of o.insights; track $index) { <li><app-icon name="bolt" /><span>{{ 'co.insight.' + i.code | t: i.params }}</span></li> }
            </ul>
            <p class="muted small" style="margin-top: 8px">{{ 'co.insightsHint' | t }}</p>
          </section>
        }
      </div>
    } @else {
      <p class="empty">{{ 'co.loading' | t }}</p>
    }
  `,
})
export class OverviewTabComponent {
  readonly store = inject(CompanyStore);
  readonly about = ABOUT;
  readonly editing = signal(false);
  readonly busy = signal(false);
  draft: Record<AboutKey, string> = { description: '', products: '', audience: '', problem: '', advantage: '' };

  readonly counters = computed(() => {
    const c = this.store.overview()?.counts;
    return [
      { key: 'employees', value: c?.employees ?? 0, tab: 'org' as Tab },
      { key: 'departments', value: c?.departments ?? 0, tab: 'departments' as Tab },
      { key: 'directions', value: c?.directions ?? 0, tab: 'departments' as Tab },
    ];
  });

  readonly place = computed(() => {
    const c = this.store.overview()?.company;
    return [c?.city, c?.country].filter(Boolean).join(', ');
  });

  site() {
    const w = this.store.overview()?.company.website ?? '';
    return /^https?:\/\//i.test(w) ? w : `https://${w}`;
  }

  value(k: AboutKey) {
    const c = this.store.overview()?.company;
    return k === 'description' ? c?.description : c?.businessProfile?.[k];
  }

  startEdit() {
    for (const k of ABOUT) this.draft[k] = this.value(k) ?? '';
    this.editing.set(true);
  }

  save() {
    this.busy.set(true);
    this.store.run(this.store.saveProfile({ ...this.draft })).subscribe({
      next: () => this.editing.set(false),
      error: (e) => {
        this.store.fail(e);
        this.busy.set(false);
      },
      complete: () => this.busy.set(false),
    });
  }
}
