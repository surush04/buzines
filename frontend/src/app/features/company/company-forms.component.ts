import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, switchMap } from 'rxjs';
import { TranslationService } from '../../core/i18n/translation.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { CompanyStore, Emp, FormRequest, fullName } from './company-store';

/** Values of the open form; each dialog fills its own fields. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Model = any;
const KINDS = ['DEPARTMENT', 'BRANCH', 'BUSINESS_UNIT', 'DIRECTION'];
const STATUSES = ['ACTIVE', 'ON_VACATION', 'SICK_LEAVE', 'INACTIVE'];
const lines = (s: string | undefined) => (s ?? '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
const date = (s: string | null | undefined) => (s ? s.slice(0, 10) : '');
const orNull = (s: string | null | undefined) => (s ? s : null);

/** All create and edit dialogs of the Company section. */
@Component({
  selector: 'app-co-forms',
  standalone: true,
  imports: [FormsModule, TranslatePipe, IconComponent],
  template: `
    @if (store.form(); as f) {
      <div class="modal-back" (click)="close()"></div>
      <form class="modal" role="dialog" aria-modal="true" (ngSubmit)="submit(f)">
        <button type="button" class="x btn icon" [attr.aria-label]="'co.close' | t" (click)="close()"><app-icon name="close" /></button>
        <h3>{{ heading(f) }}</h3>

        @if (login(); as l) {
          <p class="note">{{ 'co.form.loginNote' | t }}</p>
          <dl class="card"><dt>Email</dt><dd><b>{{ l.email }}</b></dd><dt>{{ 'co.form.password' | t }}</dt><dd><b>{{ l.password }}</b></dd></dl>
          <div class="foot"><button type="button" class="btn primary" (click)="close()">{{ 'co.done' | t }}</button></div>
        } @else {
          @switch (f.kind) {
            @case ('profile') {
              <div class="cols">
                <label class="field"><span>{{ 'co.f.name' | t }} *</span><input name="name" required maxlength="160" [(ngModel)]="m.name" /></label>
                <label class="field"><span>{{ 'co.f.industry' | t }}</span><input name="industry" maxlength="160" [(ngModel)]="m.industry" /></label>
                <label class="field"><span>{{ 'co.f.businessType' | t }}</span><input name="businessType" maxlength="160" [(ngModel)]="m.businessType" /></label>
                <label class="field"><span>{{ 'co.f.founded' | t }}</span><input type="date" name="foundedAt" [(ngModel)]="m.foundedAt" /></label>
                <label class="field"><span>{{ 'co.f.country' | t }}</span><input name="country" maxlength="120" [(ngModel)]="m.country" /></label>
                <label class="field"><span>{{ 'co.f.city' | t }}</span><input name="city" maxlength="120" [(ngModel)]="m.city" /></label>
              </div>
              <label class="field"><span>{{ 'co.f.description' | t }}</span><textarea name="description" rows="3" maxlength="4000" [(ngModel)]="m.description"></textarea></label>
              <label class="field"><span>{{ 'co.f.address' | t }}</span><input name="address" maxlength="300" [(ngModel)]="m.address" /></label>
              <div class="cols">
                <label class="field"><span>{{ 'co.f.phone' | t }}</span><input name="phone" maxlength="60" [(ngModel)]="m.phone" /></label>
                <label class="field"><span>Email</span><input type="email" name="email" maxlength="160" [(ngModel)]="m.email" /></label>
                <label class="field"><span>{{ 'co.f.website' | t }}</span><input name="website" maxlength="300" [(ngModel)]="m.website" /></label>
                <label class="field"><span>{{ 'co.f.currency' | t }}</span>
                  <select name="currency" [(ngModel)]="m.currency">@for (c of currencies; track c) { <option [value]="c">{{ c }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.timezone' | t }}</span>
                  <select name="timezone" [(ngModel)]="m.timezone">@for (z of zones; track z) { <option [value]="z">{{ z }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.logo' | t }}</span><input type="file" accept="image/png,image/jpeg,image/webp" (change)="pick($event)" /></label>
              </div>
            }

            @case ('department') {
              <div class="cols">
                <label class="field"><span>{{ 'co.f.deptName' | t }} *</span><input name="name" required maxlength="120" [(ngModel)]="m.name" /></label>
                <label class="field"><span>{{ 'co.f.kind' | t }}</span>
                  <select name="kind" [(ngModel)]="m.kind">@for (k of kinds; track k) { <option [value]="k">{{ 'co.kind.' + k | t }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.head' | t }}</span>
                  <select name="managerId" [(ngModel)]="m.managerId"><option [ngValue]="null">—</option>@for (e of store.people(); track e.id) { <option [ngValue]="e.id">{{ name(e) }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.parent' | t }}</span>
                  <select name="parentId" [(ngModel)]="m.parentId"><option [ngValue]="null">—</option>@for (d of parentOptions(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }</select>
                </label>
              </div>
              <label class="field"><span>{{ 'co.f.description' | t }}</span><textarea name="description" rows="2" maxlength="4000" [(ngModel)]="m.description"></textarea></label>
              <label class="field"><span>{{ 'co.f.functions' | t }}</span><textarea name="functions" rows="2" maxlength="4000" [(ngModel)]="m.functions"></textarea></label>
              <label class="field"><span>{{ 'co.f.zone' | t }}</span><textarea name="responsibility" rows="2" maxlength="4000" [(ngModel)]="m.responsibility" [placeholder]="'co.f.zoneHint' | t"></textarea></label>
              <div class="field"><span>{{ 'co.f.members' | t }}</span>
                <div class="picks">
                  @for (e of store.people(); track e.id) {
                    <label class="check"><input type="checkbox" [checked]="m.employeeIds.includes(e.id)" (change)="toggle(m.employeeIds, e.id)" />{{ name(e) }} <span class="muted small">{{ store.dept(e.departmentId)?.name }}</span></label>
                  } @empty { <p class="muted small">{{ 'co.noPeople' | t }}</p> }
                </div>
              </div>
              @if (!f.item) { <label class="field"><span>{{ 'co.f.kpis' | t }}</span><textarea name="kpis" rows="2" [(ngModel)]="m.kpis" [placeholder]="'co.f.kpisHint' | t"></textarea></label> }
            }

            @case ('position') {
              <div class="cols">
                <label class="field"><span>{{ 'co.f.posTitle' | t }} *</span><input name="title" required maxlength="120" [(ngModel)]="m.title" [placeholder]="'co.f.posHint' | t" /></label>
                <label class="field"><span>{{ 'co.f.department' | t }}</span>
                  <select name="departmentId" [(ngModel)]="m.departmentId"><option [ngValue]="null">—</option>@for (d of store.departments(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.reportsTo' | t }}</span>
                  <select name="reportsToId" [(ngModel)]="m.reportsToId"><option [ngValue]="null">—</option>@for (p of positionParents(); track p.id) { <option [ngValue]="p.id">{{ p.title }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.holder' | t }}</span>
                  <select name="employeeId" [(ngModel)]="m.employeeId"><option [ngValue]="null">{{ 'co.vacant' | t }}</option>@for (e of store.people(); track e.id) { <option [ngValue]="e.id">{{ name(e) }}</option> }</select>
                </label>
              </div>
              <label class="check"><input type="checkbox" name="isHead" [(ngModel)]="m.isHead" />{{ 'co.f.isHead' | t }}</label>
              <label class="field"><span>{{ 'co.f.duties' | t }}</span><textarea name="responsibilities" rows="3" maxlength="4000" [(ngModel)]="m.responsibilities"></textarea></label>
              <label class="field"><span>{{ 'co.f.authorities' | t }}</span><textarea name="authorities" rows="2" maxlength="4000" [(ngModel)]="m.authorities"></textarea></label>
              <label class="field"><span>{{ 'co.f.zone' | t }}</span><textarea name="responsibility" rows="2" maxlength="4000" [(ngModel)]="m.responsibility" [placeholder]="'co.f.zoneHint' | t"></textarea></label>
              <label class="field"><span>{{ 'co.f.requirements' | t }}</span><textarea name="requirements" rows="2" maxlength="4000" [(ngModel)]="m.requirements"></textarea></label>
              <label class="field"><span>{{ 'co.f.kpis' | t }}</span><textarea name="kpis" rows="2" [(ngModel)]="m.kpis" [placeholder]="'co.f.kpisHint' | t"></textarea></label>
            }

            @case ('employee') {
              <div class="row" style="margin-bottom: 12px">
                <button type="button" class="btn" [class.on]="!m.linkExisting" (click)="m.linkExisting = false">{{ 'co.f.newPerson' | t }}</button>
                <button type="button" class="btn" [class.on]="m.linkExisting" (click)="m.linkExisting = true">{{ 'co.f.existingPerson' | t }}</button>
              </div>
              @if (m.linkExisting) {
                <label class="field"><span>{{ 'co.f.existing' | t }} *</span>
                  <select name="existingId" required [(ngModel)]="m.existingId"><option [ngValue]="null">—</option>@for (e of store.org()?.employees ?? []; track e.id) { <option [ngValue]="e.id">{{ name(e) }} · {{ e.email }}{{ e.active ? '' : ' (' + ('co.status.' + e.status | t) + ')' }}</option> }</select>
                </label>
              } @else {
                <div class="cols">
                  <label class="field"><span>{{ 'co.f.firstName' | t }} *</span><input name="firstName" required maxlength="80" [(ngModel)]="m.firstName" /></label>
                  <label class="field"><span>{{ 'co.f.lastName' | t }}</span><input name="lastName" maxlength="80" [(ngModel)]="m.lastName" /></label>
                  <label class="field"><span>Email *</span><input type="email" name="email" required maxlength="160" [(ngModel)]="m.email" /></label>
                  <label class="field"><span>{{ 'co.f.phone' | t }}</span><input name="phone" maxlength="60" [(ngModel)]="m.phone" /></label>
                  <label class="field"><span>{{ 'co.f.photo' | t }}</span><input type="file" accept="image/png,image/jpeg,image/webp" (change)="pick($event)" /></label>
                </div>
                @if (duplicate(); as d) { <p class="note">{{ 'co.f.duplicate' | t: { name: name(d) } }}</p> }
              }
              <div class="cols">
                <label class="field"><span>{{ 'co.f.position' | t }}</span>
                  <select name="positionId" [(ngModel)]="m.positionId"><option [ngValue]="null">—</option>@for (p of vacant(); track p.id) { <option [ngValue]="p.id">{{ p.title }}</option> }</select>
                </label>
                @if (!m.positionId) { <label class="field"><span>{{ 'co.f.title' | t }}</span><input name="title" maxlength="120" [(ngModel)]="m.title" /></label> }
                <label class="field"><span>{{ 'co.f.department' | t }}</span>
                  <select name="departmentId" [(ngModel)]="m.departmentId"><option [ngValue]="null">—</option>@for (d of store.departments(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.manager' | t }}</span>
                  <select name="managerId" [(ngModel)]="m.managerId"><option [ngValue]="null">{{ 'co.f.ownerTop' | t }}</option>@for (e of store.people(); track e.id) { <option [ngValue]="e.id">{{ name(e) }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.hiredAt' | t }}</span><input type="date" name="hiredAt" [(ngModel)]="m.hiredAt" /></label>
                <label class="field"><span>{{ 'co.f.status' | t }}</span>
                  <select name="status" [(ngModel)]="m.status">@for (s of statuses; track s) { <option [value]="s">{{ 'co.status.' + s | t }}</option> }</select>
                </label>
              </div>
              <label class="field"><span>{{ 'co.f.duties' | t }}</span><textarea name="duties" rows="2" maxlength="4000" [(ngModel)]="m.duties"></textarea></label>
              <label class="field"><span>{{ 'co.f.authorities' | t }}</span><textarea name="authorities" rows="2" maxlength="4000" [(ngModel)]="m.authorities"></textarea></label>
            }

            @case ('move') {
              <p class="muted" style="margin-bottom: 10px">{{ name(f.employee) }} · {{ store.title(f.employee) }} · {{ store.dept(f.employee.departmentId)?.name ?? ('co.noDept' | t) }}</p>
              <div class="cols">
                <label class="field"><span>{{ 'co.f.newDepartment' | t }}</span>
                  <select name="departmentId" [(ngModel)]="m.departmentId"><option [ngValue]="null">—</option>@for (d of store.departments(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.newPosition' | t }}</span>
                  <select name="positionId" [(ngModel)]="m.positionId"><option [ngValue]="null">—</option>@for (p of vacant(f.employee.id); track p.id) { <option [ngValue]="p.id">{{ p.title }}{{ p.isHead ? ' ★' : '' }}</option> }</select>
                </label>
                @if (!m.positionId) { <label class="field"><span>{{ 'co.f.title' | t }}</span><input name="title" maxlength="120" [(ngModel)]="m.title" /></label> }
                <label class="field"><span>{{ 'co.f.newManager' | t }}</span>
                  <select name="managerId" [(ngModel)]="m.managerId"><option [ngValue]="null">{{ 'co.f.ownerTop' | t }}</option>@for (e of managerOptions(f.employee); track e.id) { <option [ngValue]="e.id">{{ name(e) }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.effective' | t }}</span><input type="date" name="effectiveAt" [(ngModel)]="m.effectiveAt" /></label>
              </div>
              <label class="field"><span>{{ 'co.f.duties' | t }}</span><textarea name="duties" rows="2" maxlength="4000" [(ngModel)]="m.duties"></textarea></label>
              <label class="field"><span>{{ 'co.f.authorities' | t }}</span><textarea name="authorities" rows="2" maxlength="4000" [(ngModel)]="m.authorities"></textarea></label>
              <label class="field"><span>{{ 'co.f.reason' | t }}{{ f.mode === 'DEMOTE' ? ' *' : '' }}</span><textarea name="reason" rows="2" maxlength="1000" [required]="f.mode === 'DEMOTE'" [(ngModel)]="m.reason"></textarea></label>
              @if (f.mode !== 'MOVE') { <label class="check"><input type="checkbox" name="confirmed" [(ngModel)]="m.confirmed" />{{ 'co.f.confirm' | t }}</label> }
            }

            @case ('manager') {
              <p class="muted" style="margin-bottom: 10px">{{ name(f.employee) }} · {{ 'co.f.current' | t }}: {{ name(store.emp(f.employee.managerId)) || ('co.f.ownerTop' | t) }}</p>
              <label class="field"><span>{{ 'co.f.newManager' | t }}</span>
                <select name="managerId" [(ngModel)]="m.managerId"><option [ngValue]="null">{{ 'co.f.ownerTop' | t }}</option>@for (e of managerOptions(f.employee); track e.id) { <option [ngValue]="e.id">{{ name(e) }}</option> }</select>
              </label>
              <label class="field"><span>{{ 'co.f.reason' | t }}</span><textarea name="reason" rows="2" maxlength="1000" [(ngModel)]="m.reason"></textarea></label>
            }

            @case ('remove') {
              <p class="note">{{ 'co.f.removeNote' | t: { name: name(f.employee) } }}</p>
              <label class="check"><input type="radio" name="mode" value="INACTIVE" [(ngModel)]="m.mode" />{{ 'co.f.modeInactive' | t }}</label>
              <label class="check"><input type="radio" name="mode" value="TERMINATE" [(ngModel)]="m.mode" />{{ 'co.f.modeTerminate' | t }}</label>
              <p class="muted small" style="margin: 0 0 10px">{{ 'co.f.transferHint' | t }}</p>
              <label class="field"><span>{{ 'co.f.successor' | t }}{{ m.mode === 'TERMINATE' ? ' *' : '' }}</span>
                <select name="successorId" [(ngModel)]="m.successorId"><option [ngValue]="null">—</option>@for (e of others(f.employee); track e.id) { <option [ngValue]="e.id">{{ name(e) }}</option> }</select>
              </label>
              <label class="field"><span>{{ 'co.f.reason' | t }}</span><textarea name="reason" rows="2" maxlength="1000" [(ngModel)]="m.reason"></textarea></label>
              @if (m.mode === 'TERMINATE') { <label class="check"><input type="checkbox" name="confirmed" [(ngModel)]="m.confirmed" />{{ 'co.f.confirm' | t }}</label> }
            }

            @case ('assign') {
              <p class="muted" style="margin-bottom: 10px">{{ f.position.title }} · {{ store.dept(f.position.departmentId)?.name }}</p>
              <label class="field"><span>{{ 'co.f.employee' | t }} *</span>
                <select name="employeeId" required [(ngModel)]="m.employeeId"><option [ngValue]="null">—</option>@for (e of store.people(); track e.id) { <option [ngValue]="e.id">{{ name(e) }} · {{ store.title(e) }}</option> }</select>
              </label>
              <p class="muted small">{{ 'co.f.assignHint' | t }}</p>
            }

            @case ('regulation') {
              <label class="field"><span>{{ 'co.f.regTitle' | t }} *</span><input name="title" maxlength="200" [(ngModel)]="m.title" /></label>
              <label class="field"><span>{{ 'co.f.regText' | t }}</span><textarea name="content" rows="8" maxlength="60000" [(ngModel)]="m.content"></textarea></label>
              <label class="field"><span>{{ 'co.f.regFile' | t }}</span><input type="file" accept=".pdf,.docx,.txt,.md" (change)="pick($event)" /></label>
              <div class="cols">
                <label class="field"><span>{{ 'co.f.department' | t }}</span>
                  <select name="departmentId" [(ngModel)]="m.departmentId"><option [ngValue]="null">{{ 'co.allCompany' | t }}</option>@for (d of store.departments(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.position' | t }}</span>
                  <select name="positionId" [(ngModel)]="m.positionId"><option [ngValue]="null">—</option>@for (p of store.positions(); track p.id) { <option [ngValue]="p.id">{{ p.title }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.responsible' | t }}</span>
                  <select name="responsibleId" [(ngModel)]="m.responsibleId"><option [ngValue]="null">—</option>@for (e of store.people(); track e.id) { <option [ngValue]="e.id">{{ name(e) }}</option> }</select>
                </label>
                <label class="field"><span>{{ 'co.f.effective' | t }}</span><input type="date" name="effectiveAt" [(ngModel)]="m.effectiveAt" /></label>
              </div>
              @if (f.item) { <p class="muted small">{{ 'co.f.versionHint' | t: { v: f.item.version } }}</p> }
            }
          }

          @if (store.error()) { <p class="co-error" role="alert">{{ store.error() }}</p> }
          <div class="foot">
            <button type="button" class="btn" (click)="close()">{{ 'co.cancel' | t }}</button>
            <button type="submit" class="btn primary" [disabled]="busy() || !valid(f)">{{ 'co.save' | t }}</button>
          </div>
        }
      </form>
    }
  `,
})
export class CompanyFormsComponent {
  readonly store = inject(CompanyStore);
  private i18n = inject(TranslationService);
  readonly busy = signal(false);
  readonly login = signal<{ email: string; password: string } | null>(null);
  readonly kinds = KINDS;
  readonly statuses = STATUSES;
  readonly currencies = ['TJS', 'USD', 'EUR', 'RUB', 'UZS', 'KZT'];
  readonly zones = ['Asia/Dushanbe', 'Asia/Tashkent', 'Asia/Almaty', 'Europe/Moscow', 'Europe/Istanbul', 'Asia/Dubai', 'Europe/London', 'UTC'];
  readonly name = fullName;
  m: Model = {};
  private file: File | null = null;

  /** Department being edited and its sub-departments cannot become its parent. */
  readonly parentOptions = computed(() => {
    const f = this.store.form();
    const self = f?.kind === 'department' ? f.item?.id : null;
    if (!self) return this.store.departments();
    const below = new Set<string>([self]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const d of this.store.departments()) if (d.parentId && below.has(d.parentId) && !below.has(d.id)) { below.add(d.id); grew = true; }
    }
    return this.store.departments().filter((d) => !below.has(d.id));
  });

  readonly positionParents = computed(() => {
    const f = this.store.form();
    const self = f?.kind === 'position' ? f.item?.id : null;
    if (!self) return this.store.positions();
    const below = new Set<string>([self]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of this.store.positions()) if (p.reportsToId && below.has(p.reportsToId) && !below.has(p.id)) { below.add(p.id); grew = true; }
    }
    return this.store.positions().filter((p) => !below.has(p.id));
  });

  constructor() {
    effect(() => {
      const f = this.store.form();
      this.file = null;
      this.login.set(null);
      if (f) this.m = this.initial(f);
    });
  }

  duplicate() {
    const email = (this.m['email'] ?? '').trim().toLowerCase();
    return email ? (this.store.org()?.employees.find((e) => e.email.toLowerCase() === email) ?? null) : null;
  }

  /** Vacant positions, plus the one the person holds now. */
  vacant(holderId?: string) {
    return this.store.positions().filter((p) => !p.employeeId || p.employeeId === holderId || !this.store.emp(p.employeeId)?.active);
  }

  managerOptions(e: Emp) {
    const below = this.store.descendants(e.id);
    return this.store.people().filter((p) => p.id !== e.id && !below.has(p.id));
  }

  others(e: Emp) {
    return this.store.people().filter((p) => p.id !== e.id);
  }

  toggle(list: string[], id: string) {
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push(id);
  }

  pick(ev: Event) {
    this.file = (ev.target as HTMLInputElement).files?.[0] ?? null;
  }

  heading(f: FormRequest): string {
    const t = (k: string) => this.i18n.t(k);
    switch (f.kind) {
      case 'profile': return t('co.form.profile');
      case 'department': return t(f.item ? 'co.form.editDept' : 'co.form.addDept');
      case 'position': return t(f.item ? 'co.form.editRole' : 'co.form.addRole');
      case 'employee': return t('co.form.addEmployee');
      case 'move': return t(`co.form.${f.mode.toLowerCase()}`);
      case 'manager': return t('co.form.manager');
      case 'remove': return t('co.form.remove');
      case 'assign': return t('co.form.assign');
      case 'regulation': return t(f.item ? 'co.form.editReg' : 'co.form.addReg');
    }
  }

  valid(f: FormRequest): boolean {
    const m = this.m;
    switch (f.kind) {
      case 'profile': return !!m['name']?.trim();
      case 'department': return !!m['name']?.trim();
      case 'position': return !!m['title']?.trim();
      case 'employee': return m['linkExisting'] ? !!m['existingId'] : !!m['firstName']?.trim() && !!m['email']?.trim();
      case 'move': return (f.mode !== 'DEMOTE' || !!m['reason']?.trim()) && (f.mode === 'MOVE' || !!m['confirmed']);
      case 'remove': return m['mode'] === 'INACTIVE' || (!!m['confirmed']);
      case 'assign': return !!m['employeeId'];
      case 'regulation': return !!(m['title']?.trim() || this.file) && !!(m['content']?.trim() || this.file || f.item);
      default: return true;
    }
  }

  private initial(f: FormRequest): Model {
    const o = this.store.overview()?.company;
    switch (f.kind) {
      case 'profile':
        return {
          name: o?.name ?? '', industry: o?.industry ?? '', businessType: o?.businessType ?? '', description: o?.description ?? '',
          foundedAt: date(o?.foundedAt), country: o?.country ?? '', city: o?.city ?? '', address: o?.address ?? '', phone: o?.phone ?? '',
          email: o?.email ?? '', website: o?.website ?? '', currency: o?.currency ?? 'TJS', timezone: o?.timezone ?? 'Asia/Dushanbe',
        };
      case 'department': {
        const d = f.item;
        return {
          name: d?.name ?? '', kind: d?.kind ?? 'DEPARTMENT', description: d?.description ?? '', managerId: d?.managerId ?? null,
          parentId: d?.parentId ?? f.parentId ?? null, functions: d?.functions ?? '', responsibility: d?.responsibility ?? '', kpis: '',
          employeeIds: d ? this.store.people().filter((e) => e.departmentId === d.id).map((e) => e.id) : [],
        };
      }
      case 'position': {
        const p = f.item;
        return {
          title: p?.title ?? '', departmentId: p?.departmentId ?? f.departmentId ?? null, reportsToId: p?.reportsToId ?? null, employeeId: p?.employeeId ?? null,
          responsibilities: p?.responsibilities ?? '', authorities: p?.authorities ?? '', requirements: p?.requirements ?? '',
          responsibility: p?.responsibility ?? '', isHead: p?.isHead ?? false, kpis: (p?.kpis ?? []).map((k) => k.name).join('\n'),
        };
      }
      case 'employee':
        return { linkExisting: false, existingId: null, firstName: '', lastName: '', email: '', phone: '', positionId: null, title: '', departmentId: null, managerId: null, hiredAt: '', status: 'ACTIVE', duties: '', authorities: '' };
      case 'move': {
        const e = f.employee;
        return { departmentId: e.departmentId, positionId: e.positionId, title: e.role, managerId: e.managerId, duties: e.duties ?? '', authorities: e.authorities ?? '', effectiveAt: new Date().toISOString().slice(0, 10), reason: '', confirmed: false };
      }
      case 'manager':
        return { managerId: f.employee.managerId, reason: '' };
      case 'remove':
        return { mode: 'INACTIVE', successorId: f.employee.managerId, reason: '', confirmed: false };
      case 'assign':
        return { employeeId: f.position.employeeId };
      case 'regulation': {
        const r = f.item;
        return { title: r?.title ?? '', content: r?.content ?? '', departmentId: r?.departmentId ?? null, positionId: r?.positionId ?? null, responsibleId: r?.responsibleId ?? null, effectiveAt: date(r?.effectiveAt) };
      }
    }
  }

  close() {
    this.store.form.set(null);
    this.store.error.set('');
  }

  submit(f: FormRequest) {
    if (!this.valid(f) || this.busy()) return;
    const m = this.m;
    const s = this.store;
    let req: Observable<unknown>;
    switch (f.kind) {
      case 'profile': {
        const file = this.file;
        req = file ? s.saveProfile(m).pipe(switchMap(() => s.uploadLogo(file))) : s.saveProfile(m);
        break;
      }
      case 'department': {
        const body = { name: m['name'], kind: m['kind'], description: m['description'], managerId: m['managerId'], parentId: m['parentId'], functions: m['functions'], responsibility: m['responsibility'], employeeIds: m['employeeIds'], ...(f.item ? {} : { kpis: lines(m['kpis']) }) };
        req = f.item ? s.updateDepartment(f.item.id, body) : s.createDepartment(body);
        break;
      }
      case 'position': {
        const body = { title: m['title'], departmentId: m['departmentId'], reportsToId: m['reportsToId'], employeeId: m['employeeId'], responsibilities: m['responsibilities'], authorities: m['authorities'], requirements: m['requirements'], responsibility: m['responsibility'], isHead: m['isHead'], kpis: lines(m['kpis']) };
        req = f.item ? s.updatePosition(f.item.id, body) : s.createPosition(body);
        break;
      }
      case 'employee': {
        const body = m['linkExisting']
          ? { existingId: m['existingId'], positionId: orNull(m['positionId']) ?? undefined, title: m['title'] || undefined, departmentId: m['departmentId'], managerId: m['managerId'], status: m['status'], duties: m['duties'] || undefined, authorities: m['authorities'] || undefined, hiredAt: m['hiredAt'] || undefined }
          : { firstName: m['firstName'], lastName: m['lastName'], email: m['email'], phone: m['phone'] || undefined, positionId: orNull(m['positionId']) ?? undefined, title: m['title'] || undefined, departmentId: m['departmentId'], managerId: m['managerId'], hiredAt: m['hiredAt'] || undefined, status: m['status'], duties: m['duties'], authorities: m['authorities'] };
        const file = this.file;
        this.busy.set(true);
        s.run(s.addEmployee(body), (res) => {
          if (file) s.uploadPhoto(res.id, file).subscribe({ next: () => s.load(), error: (e) => s.fail(e) });
          if (res.login) this.login.set(res.login);
          else this.close();
          if (res.linked) s.notify('co.linked');
        }).subscribe({ error: (e) => { s.fail(e); this.busy.set(false); }, complete: () => this.busy.set(false) });
        return;
      }
      case 'move':
        req = s.move(f.employee.id, {
          kind: f.mode, departmentId: m['departmentId'], positionId: m['positionId'] ?? null, title: m['positionId'] ? undefined : m['title'],
          managerId: m['managerId'], duties: m['duties'], authorities: m['authorities'], effectiveAt: m['effectiveAt'] || undefined, reason: m['reason'] || undefined,
        });
        break;
      case 'manager':
        req = s.changeManager(f.employee.id, { managerId: m['managerId'], reason: m['reason'] || undefined });
        break;
      case 'remove':
        req = s.remove(f.employee.id, { mode: m['mode'], successorId: m['successorId'] ?? undefined, reason: m['reason'] || undefined });
        s.profileId.set(null);
        break;
      case 'assign':
        req = s.assign(f.position.id, m['employeeId']);
        break;
      case 'regulation': {
        const body = { title: m['title'], content: this.file ? undefined : m['content'], departmentId: m['departmentId'], positionId: m['positionId'], responsibleId: m['responsibleId'], effectiveAt: m['effectiveAt'] };
        req = f.item ? s.updateRegulation(f.item.id, body, this.file) : s.createRegulation(body, this.file);
        this.busy.set(true);
        this.send(s.run(req, () => s.regulationsChanged.update((n) => n + 1)));
        return;
      }
    }
    this.send(s.run(req!));
  }

  private send(req: Observable<unknown>) {
    this.busy.set(true);
    req.subscribe({
      next: () => this.close(),
      error: (e) => {
        this.store.fail(e);
        this.busy.set(false);
      },
      complete: () => this.busy.set(false),
    });
  }
}
