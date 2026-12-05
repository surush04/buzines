import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { CompanyStore, Regulation, fullName } from './company-store';

/** "Regulations": internal rules; each edit keeps the previous version. */
@Component({
  selector: 'app-co-regulations',
  standalone: true,
  imports: [DatePipe, TranslatePipe, IconComponent],
  template: `
    <div class="toolbar">
      <div class="row">
        <button type="button" class="btn" [class.on]="!archived()" (click)="archived.set(false)">{{ 'co.activeList' | t }}</button>
        <button type="button" class="btn" [class.on]="archived()" (click)="archived.set(true)">{{ 'co.archive' | t }}</button>
      </div>
      <span class="grow"></span>
      @if (store.canEdit()) { <button type="button" class="btn gold" (click)="store.open({ kind: 'regulation', item: null })"><app-icon name="plus" />{{ 'co.addRegulation' | t }}</button> }
    </div>
    <p class="muted small" style="margin-bottom: 10px">{{ 'co.regHint' | t }}</p>

    <section class="card">
      <ul class="list">
        @for (r of shown(); track r.id) {
          <li>
            <app-icon name="clipboard" />
            <span class="grow">
              <b>{{ r.title }}</b> <span class="chip">v{{ r.version }}</span><br />
              <span class="small muted">
                {{ r.department?.name ?? ('co.allCompany' | t) }}@if (r.position) { · {{ r.position.title }} }
                @if (r.responsible) { · {{ 'co.f.responsible' | t }}: {{ name(r.responsible) }} }
                @if (r.effectiveAt) { · {{ 'co.since' | t }} {{ r.effectiveAt | date: 'dd.MM.yyyy' }} }
              </span>
            </span>
            <button type="button" class="btn" (click)="open(r.id)">{{ 'co.open' | t }}</button>
            @if (store.canEdit()) {
              @if (r.status === 'ACTIVE') {
                <button type="button" class="btn icon" [attr.aria-label]="'co.edit' | t" (click)="edit(r.id)"><app-icon name="pencil" /></button>
                <button type="button" class="btn icon" [attr.aria-label]="'co.archiveReg' | t" [title]="'co.archiveReg' | t" (click)="setArchived(r, true)"><app-icon name="trash" /></button>
              } @else {
                <button type="button" class="btn" (click)="setArchived(r, false)">{{ 'co.restoreDept' | t }}</button>
              }
            }
          </li>
        } @empty {
          <li class="empty">{{ 'co.noRegulations' | t }}</li>
        }
      </ul>
    </section>

    @if (current(); as r) {
      <div class="panel-back" (click)="current.set(null)"></div>
      <aside class="panel" role="dialog" aria-modal="true" style="width: min(620px, 100vw)">
        <button type="button" class="x btn icon" [attr.aria-label]="'co.close' | t" (click)="current.set(null)"><app-icon name="close" /></button>
        <span class="chip">v{{ shownVersion()?.version ?? r.version }}</span>
        <h3>{{ shownVersion()?.title ?? r.title }}</h3>
        @if (r.fileName) { <p class="small muted">{{ r.fileName }}</p> }
        <p class="pre" style="margin-top: 12px">{{ shownVersion()?.content ?? r.content }}</p>
        <h4>{{ 'co.versions' | t }}</h4>
        <ul class="list">
          @for (v of r.versions ?? []; track v.id) {
            <li>
              <span class="grow">v{{ v.version }} · {{ v.createdAt | date: 'dd.MM.yyyy HH:mm' }}</span>
              <button type="button" class="btn" [class.on]="version() === v.version" (click)="version.set(v.version)">{{ 'co.view' | t }}</button>
            </li>
          }
        </ul>
      </aside>
    }
  `,
})
export class RegulationsTabComponent {
  readonly store = inject(CompanyStore);
  readonly list = signal<Regulation[]>([]);
  readonly archived = signal(false);
  readonly current = signal<Regulation | null>(null);
  readonly version = signal<number | null>(null);
  readonly name = fullName;

  readonly shown = computed(() => this.list().filter((r) => (r.status === 'ARCHIVED') === this.archived()));
  readonly shownVersion = computed(() => this.current()?.versions?.find((v) => v.version === this.version()) ?? null);

  constructor() {
    effect(() => {
      this.store.regulationsChanged();
      untracked(() => this.load());
    });
  }

  load() {
    this.store.regulations().subscribe({ next: (l) => this.list.set(l), error: (e) => this.store.fail(e) });
  }

  open(id: string) {
    this.store.regulation(id).subscribe({
      next: (r) => {
        this.version.set(r.version);
        this.current.set(r);
      },
      error: (e) => this.store.fail(e),
    });
  }

  edit(id: string) {
    this.store.regulation(id).subscribe({ next: (r) => this.store.open({ kind: 'regulation', item: r }), error: (e) => this.store.fail(e) });
  }

  setArchived(r: Regulation, archive: boolean) {
    this.store.run(this.store.setRegulationStatus(r.id, archive)).subscribe({ next: () => this.load(), error: (e) => this.store.fail(e) });
  }
}
