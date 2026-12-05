import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { CompanyStore, fullName, initials } from './company-store';

/** Profile of one person in the structure, with the HR actions. */
@Component({
  selector: 'app-co-employee-panel',
  standalone: true,
  imports: [DatePipe, TranslatePipe, IconComponent],
  template: `
    @if (store.profile(); as e) {
      <div class="panel-back" (click)="close()"></div>
      <aside class="panel" role="dialog" aria-modal="true">
        <button type="button" class="x btn icon" [attr.aria-label]="'co.close' | t" (click)="close()"><app-icon name="close" /></button>
        <div class="row">
          <label class="avatar big" [style.cursor]="store.canEdit() ? 'pointer' : 'default'" [title]="store.canEdit() ? ('co.f.photo' | t) : ''">
            @if (e.photoUrl) { <img [src]="e.photoUrl" alt="" /> } @else { {{ initial(e) }} }
            @if (store.canEdit()) { <input type="file" accept="image/png,image/jpeg,image/webp" hidden (change)="photo($event, e.id)" /> }
          </label>
          <div class="grow">
            <h3>{{ name(e) }}</h3>
            <p class="muted">{{ store.title(e) }}</p>
            <span class="chip" [class.ok]="e.status === 'ACTIVE'" [class.bad]="e.status === 'TERMINATED'">{{ 'co.status.' + e.status | t }}</span>
          </div>
        </div>

        <h4>{{ 'co.placement' | t }}</h4>
        <dl>
          <dt>{{ 'co.f.department' | t }}</dt><dd>{{ store.dept(e.departmentId)?.name ?? '—' }}</dd>
          <dt>{{ 'co.f.manager' | t }}</dt><dd>{{ manager() || ('co.f.ownerTop' | t) }}</dd>
          <dt>{{ 'co.subordinates' | t }}</dt><dd>{{ e.reportsCount }}</dd>
          @if (heads().length) { <dt>{{ 'co.heads' | t }}</dt><dd>{{ heads().join(', ') }}</dd> }
          <dt>Email</dt><dd>{{ e.email }}</dd>
          @if (e.phone) { <dt>{{ 'co.f.phone' | t }}</dt><dd>{{ e.phone }}</dd> }
          @if (e.hiredAt) { <dt>{{ 'co.f.hiredAt' | t }}</dt><dd>{{ e.hiredAt | date: 'dd.MM.yyyy' }}</dd> }
        </dl>

        <h4>{{ 'co.f.duties' | t }}</h4>
        <p class="pre">{{ e.duties || position()?.responsibilities || ('co.notSet' | t) }}</p>
        <h4>{{ 'co.f.authorities' | t }}</h4>
        <p class="pre">{{ e.authorities || position()?.authorities || ('co.notSet' | t) }}</p>
        @if (position()?.responsibility) {
          <h4>{{ 'co.f.zone' | t }}</h4>
          <p class="pre">{{ position()!.responsibility }}</p>
        }
        @if (e.kpis.length || position()?.kpis?.length) {
          <h4>KPI</h4>
          <ul class="list">
            @for (k of e.kpis; track k.id) { <li><span class="grow">{{ k.name }}</span><b>{{ k.factValue ?? '—' }} / {{ k.planValue ?? '—' }} {{ k.unit }}</b></li> }
            @for (k of position()?.kpis ?? []; track k.id) { <li><span class="grow">{{ k.name }}</span><span class="chip">{{ 'co.roleKpi' | t }}</span></li> }
          </ul>
        }

        @if (store.canEdit()) {
          <h4>{{ 'co.actions' | t }}</h4>
          @if (e.active) {
            <div class="row">
              <button type="button" class="btn" (click)="store.open({ kind: 'move', mode: 'MOVE', employee: e })"><app-icon name="arrow" />{{ 'co.move' | t }}</button>
              <button type="button" class="btn" (click)="store.open({ kind: 'move', mode: 'PROMOTE', employee: e })"><app-icon name="up" />{{ 'co.promote' | t }}</button>
              <button type="button" class="btn" (click)="store.open({ kind: 'move', mode: 'DEMOTE', employee: e })">{{ 'co.demote' | t }}</button>
              <button type="button" class="btn" (click)="store.open({ kind: 'manager', employee: e })"><app-icon name="org" />{{ 'co.changeManager' | t }}</button>
              <button type="button" class="btn danger" (click)="store.open({ kind: 'remove', employee: e })"><app-icon name="close" />{{ 'co.removeFromOrg' | t }}</button>
            </div>
          } @else {
            <button type="button" class="btn" (click)="reactivate(e.id)">{{ 'co.reactivate' | t }}</button>
          }
        }
      </aside>
    }
  `,
})
export class EmployeePanelComponent {
  readonly store = inject(CompanyStore);
  readonly name = fullName;
  readonly initial = initials;

  readonly position = computed(() => this.store.pos(this.store.profile()?.positionId));
  readonly manager = computed(() => fullName(this.store.emp(this.store.profile()?.managerId)));
  readonly heads = computed(() => this.store.departments().filter((d) => d.managerId === this.store.profileId()).map((d) => d.name));

  close() {
    this.store.profileId.set(null);
  }

  photo(ev: Event, id: string) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (file) this.store.run(this.store.uploadPhoto(id, file)).subscribe({ error: (e) => this.store.fail(e) });
  }

  reactivate(id: string) {
    this.store.run(this.store.reactivate(id)).subscribe({ error: (e) => this.store.fail(e) });
  }
}
