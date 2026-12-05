import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { CompanyStore, Pos, fullName } from './company-store';

/** "Roles and responsibility": who does what, answers for what and may decide what. */
@Component({
  selector: 'app-co-roles',
  standalone: true,
  imports: [FormsModule, TranslatePipe, IconComponent],
  template: `
    <div class="toolbar">
      <div class="row">
        <button type="button" class="btn" [class.on]="view() === 'roles'" (click)="view.set('roles')">{{ 'co.view.roles' | t }}</button>
        <button type="button" class="btn" [class.on]="view() === 'zones'" (click)="view.set('zones')">{{ 'co.view.zones' | t }}</button>
      </div>
      <input class="search" style="max-width: 260px" type="search" [placeholder]="'co.searchRoles' | t" [ngModel]="query()" (ngModelChange)="query.set($event)" />
      <span class="grow"></span>
      @if (store.canEdit()) { <button type="button" class="btn gold" (click)="store.open({ kind: 'position', item: null })"><app-icon name="plus" />{{ 'co.addRole' | t }}</button> }
    </div>

    @if (view() === 'roles') {
      <div class="grid">
        @for (p of roles(); track p.id) {
          <article class="card">
            <div class="spread">
              <div>
                <b style="font-size: 15px">{{ p.title }}</b>@if (p.isHead) { <span class="chip gold" style="margin-left: 6px">{{ 'co.headRole' | t }}</span> }
                <p class="small muted">{{ store.dept(p.departmentId)?.name ?? ('co.noDept' | t) }}@if (store.pos(p.reportsToId); as boss) { · ↑ {{ boss.title }} }</p>
              </div>
            </div>
            <p style="margin: 8px 0">
              @if (holder(p); as h) {
                <button type="button" class="chip ok" (click)="store.profileId.set(h.id)">{{ name(h) }}</button>
              } @else { <span class="chip bad">{{ 'co.vacant' | t }}</span> }
            </p>
            @if (p.responsibilities) { <p class="small"><b>{{ 'co.f.duties' | t }}:</b> <span class="pre">{{ p.responsibilities }}</span></p> }
            @if (p.authorities) { <p class="small" style="margin-top: 4px"><b>{{ 'co.f.authorities' | t }}:</b> <span class="pre">{{ p.authorities }}</span></p> }
            @if (p.responsibility) { <p class="small" style="margin-top: 4px"><b>{{ 'co.f.zone' | t }}:</b> {{ p.responsibility }}</p> }
            @if (p.requirements) { <p class="small muted" style="margin-top: 4px">{{ 'co.f.requirements' | t }}: {{ p.requirements }}</p> }
            @if (p.kpis.length) { <p class="row" style="margin-top: 6px">@for (k of p.kpis; track k.id) { <span class="chip">{{ k.name }}</span> }</p> }
            @if (store.canEdit()) {
              <div class="row" style="margin-top: 10px">
                <button type="button" class="btn" (click)="store.open({ kind: 'position', item: p })"><app-icon name="pencil" />{{ 'co.edit' | t }}</button>
                <button type="button" class="btn" (click)="store.open({ kind: 'assign', position: p })">{{ 'co.assign' | t }}</button>
                <button type="button" class="btn icon danger" [attr.aria-label]="'co.deleteRole' | t" [title]="'co.deleteRole' | t" (click)="archive(p)"><app-icon name="trash" /></button>
              </div>
            }
          </article>
        } @empty {
          <p class="empty">{{ 'co.noRoles' | t }}</p>
        }
      </div>
    } @else {
      @for (z of zones(); track z.key) {
        <section class="card">
          <div class="card-head">
            <h2>{{ z.title }}</h2>
            @if (z.head) { <span class="chip gold">{{ 'co.f.head' | t }}: {{ z.head }}</span> }
          </div>
          <p class="pre">{{ z.zone || ('co.zoneMissing' | t) }}</p>
          <ul class="list" style="margin-top: 8px">
            @for (p of z.roles; track p.id) {
              <li>
                <span class="grow"><b>{{ p.title }}</b><br /><span class="small">{{ p.responsibility || p.responsibilities || ('co.zoneMissing' | t) }}</span></span>
                <span class="small muted">{{ holder(p) ? name(holder(p)) : ('co.vacant' | t) }}</span>
              </li>
            }
          </ul>
        </section>
      } @empty {
        <p class="empty">{{ 'co.noDepartments' | t }}</p>
      }
    }
  `,
})
export class RolesTabComponent {
  readonly store = inject(CompanyStore);
  readonly view = signal<'roles' | 'zones'>('roles');
  readonly query = signal('');
  readonly name = fullName;

  readonly roles = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.store
      .positions()
      .filter((p) => !q || `${p.title} ${this.store.dept(p.departmentId)?.name ?? ''} ${fullName(this.holder(p))}`.toLowerCase().includes(q));
  });

  /** What each department, and each role in it, must deliver. */
  readonly zones = computed(() => {
    const positions = this.store.positions();
    const zones = this.store.departments().map((d) => ({
      key: d.id,
      title: d.name,
      head: fullName(this.store.emp(d.managerId)),
      zone: d.responsibility,
      roles: positions.filter((p) => p.departmentId === d.id),
    }));
    const loose = positions.filter((p) => !p.departmentId);
    if (loose.length) zones.push({ key: 'none', title: this.store.t('co.noDept'), head: '', zone: null, roles: loose });
    return zones;
  });

  holder(p: Pos) {
    const e = this.store.emp(p.employeeId);
    return e?.active ? e : null;
  }

  archive(p: Pos) {
    if (!confirm(this.store.t('co.deleteRoleConfirm', { name: p.title }))) return;
    this.store.run(this.store.archivePosition(p.id)).subscribe({
      error: (err: unknown) => {
        const body = err instanceof HttpErrorResponse ? (err.error as { message?: string; holder?: string }) : null;
        if (body?.message === 'POSITION_OCCUPIED') this.store.error.set(this.store.t('co.err.POSITION_OCCUPIED_NAME', { name: body.holder ?? '' }));
        else this.store.fail(err);
      },
    });
  }
}
