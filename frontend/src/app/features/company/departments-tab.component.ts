import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { CompanyStore, DepartmentDetail, Dept, fullName } from './company-store';

interface Row {
  dept: Dept;
  depth: number;
}

/** "Departments": departments, branches and business units, as a tree. */
@Component({
  selector: 'app-co-departments',
  standalone: true,
  imports: [DatePipe, TranslatePipe, IconComponent],
  template: `
    <div class="toolbar">
      <div class="row">
        <button type="button" class="btn" [class.on]="!archived()" (click)="archived.set(false)">{{ 'co.activeList' | t }}</button>
        <button type="button" class="btn" [class.on]="archived()" (click)="archived.set(true)">{{ 'co.archive' | t }} ({{ archivedList().length }})</button>
      </div>
      <span class="grow"></span>
      @if (store.canEdit()) { <button type="button" class="btn gold" (click)="store.open({ kind: 'department', item: null })"><app-icon name="plus" />{{ 'co.createDepartment' | t }}</button> }
    </div>

    @if (blocked(); as b) {
      <div class="note bad">
        <b>{{ 'co.cannotArchive' | t: { name: b.name } }}</b>
        <p>{{ blockerText(b.blockers) }}</p>
        <p class="small">{{ 'co.reassignFirst' | t }}</p>
      </div>
    }

    <section class="card">
      <ul class="list">
        @for (r of (archived() ? archivedRows() : rows()); track r.dept.id) {
          <li [style.padding-left.px]="r.depth * 26">
            @if (r.depth) { <span class="muted">└</span> }
            <span class="grow">
              <b>{{ r.dept.name }}</b> <span class="chip">{{ 'co.kind.' + r.dept.kind | t }}</span><br />
              <span class="small muted">{{ 'co.f.head' | t }}: {{ head(r.dept) || ('co.noHead' | t) }} · {{ 'co.people' | t: { n: r.dept.employeeCount } }}</span>
              @if (r.dept.responsibility) { <br /><span class="small">{{ r.dept.responsibility }}</span> }
            </span>
            <button type="button" class="btn" (click)="openDetail(r.dept.id)">{{ 'co.open' | t }}</button>
            @if (store.canEdit()) {
              @if (r.dept.archivedAt) {
                <button type="button" class="btn" (click)="restore(r.dept)">{{ 'co.restoreDept' | t }}</button>
              } @else {
                <button type="button" class="btn icon" [attr.aria-label]="'co.edit' | t" (click)="store.open({ kind: 'department', item: r.dept })"><app-icon name="pencil" /></button>
                <button type="button" class="btn icon" [attr.aria-label]="'co.addSub' | t" [title]="'co.addSub' | t" (click)="store.open({ kind: 'department', item: null, parentId: r.dept.id })"><app-icon name="plus" /></button>
                <button type="button" class="btn icon danger" [attr.aria-label]="'co.archiveDept' | t" [title]="'co.archiveDept' | t" (click)="archive(r.dept)"><app-icon name="trash" /></button>
              }
            }
          </li>
        } @empty {
          <li class="empty">{{ (archived() ? 'co.noArchive' : 'co.noDepartments') | t }}</li>
        }
      </ul>
    </section>

    @if (detail(); as d) {
      <div class="panel-back" (click)="detail.set(null)"></div>
      <aside class="panel" role="dialog" aria-modal="true">
        <button type="button" class="x btn icon" [attr.aria-label]="'co.close' | t" (click)="detail.set(null)"><app-icon name="close" /></button>
        <span class="chip">{{ 'co.kind.' + d.kind | t }}</span>
        <h3>{{ d.name }}</h3>
        @if (d.description) { <p class="pre muted">{{ d.description }}</p> }
        <dl style="margin-top: 10px">
          <dt>{{ 'co.f.head' | t }}</dt><dd>{{ d.manager ? name(d.manager) : ('co.noHead' | t) }}</dd>
          <dt>{{ 'co.f.parent' | t }}</dt><dd>{{ d.parent?.name ?? '—' }}</dd>
          @if (d.children.length) { <dt>{{ 'co.subDepartments' | t }}</dt><dd>{{ names(d.children) }}</dd> }
        </dl>
        @if (d.functions) { <h4>{{ 'co.f.functions' | t }}</h4><p class="pre">{{ d.functions }}</p> }
        @if (d.responsibility) { <h4>{{ 'co.f.zone' | t }}</h4><p class="pre">{{ d.responsibility }}</p> }
        <h4>{{ 'co.employees' | t }} ({{ d.employees.length }})</h4>
        <ul class="list">
          @for (e of d.employees; track e.id) {
            <li><button type="button" class="grow" style="text-align: left" (click)="store.profileId.set(e.id)"><b>{{ name(e) }}</b> <span class="muted small">{{ e.role }}</span></button></li>
          } @empty { <li class="muted">—</li> }
        </ul>
        <h4>{{ 'co.positions' | t }}</h4>
        <ul class="list">
          @for (p of d.positions; track p.id) { <li><span class="grow">{{ p.title }}</span><span class="small muted">{{ p.employeeId ? name(store.emp(p.employeeId)) : ('co.vacant' | t) }}</span></li> } @empty { <li class="muted">—</li> }
        </ul>
        <h4>{{ 'co.projects' | t }}</h4>
        <ul class="list">
          @for (p of d.projects; track p.id) { <li><span class="grow">{{ p.name }}</span><span class="chip">{{ p.progress }}%</span></li> } @empty { <li class="muted">—</li> }
        </ul>
        <h4>{{ 'co.tasks' | t }}</h4>
        <ul class="list">
          @for (t of d.tasks; track t.id) { <li><span class="grow">{{ t.title }}</span><span class="small muted">{{ t.deadline | date: 'dd.MM' }}</span></li> } @empty { <li class="muted">—</li> }
        </ul>
        <h4>KPI</h4>
        <ul class="list">
          @for (k of d.kpis; track k.id) { <li><span class="grow">{{ k.name }}</span><b>{{ k.target ?? '—' }} {{ k.unit }}</b></li> } @empty { <li class="muted">—</li> }
        </ul>
        <h4>{{ 'co.tab.regulations' | t }}</h4>
        <ul class="list">
          @for (r of d.regulations; track r.id) { <li>{{ r.title }}</li> } @empty { <li class="muted">—</li> }
        </ul>
        <h4>{{ 'co.reportsList' | t }}</h4>
        <ul class="list">
          @for (r of d.reports; track r.id) { <li><span class="grow">{{ r.title }}</span><span class="small muted">{{ r.createdAt | date: 'dd.MM.yyyy' }}</span></li> } @empty { <li class="muted">—</li> }
        </ul>
      </aside>
    }
  `,
})
export class DepartmentsTabComponent {
  readonly store = inject(CompanyStore);
  readonly archived = signal(false);
  readonly detail = signal<DepartmentDetail | null>(null);
  readonly blocked = signal<{ name: string; blockers: Record<string, number> } | null>(null);
  readonly name = fullName;

  readonly archivedList = computed(() => (this.store.org()?.departments ?? []).filter((d) => d.archivedAt));
  readonly archivedRows = computed<Row[]>(() => this.archivedList().map((dept) => ({ dept, depth: 0 })));

  /** Departments in tree order: each one followed by its sub-departments. */
  readonly rows = computed<Row[]>(() => {
    const all = this.store.departments();
    const ids = new Set(all.map((d) => d.id));
    const out: Row[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const d of all.filter((x) => (parent ? x.parentId === parent : !x.parentId || !ids.has(x.parentId)))) {
        out.push({ dept: d, depth });
        if (depth < 8) walk(d.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  });

  head(d: Dept) {
    return fullName(this.store.emp(d.managerId));
  }

  names(list: { name: string }[]) {
    return list.map((x) => x.name).join(', ');
  }

  blockerText(b: Record<string, number>) {
    return Object.entries(b)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${this.store.t('co.blocker.' + k)}: ${n}`)
      .join(' · ');
  }

  openDetail(id: string) {
    this.store.department(id).subscribe({ next: (d) => this.detail.set(d), error: (e) => this.store.fail(e) });
  }

  archive(d: Dept) {
    this.blocked.set(null);
    const reason = prompt(this.store.t('co.archiveReason'), '');
    if (reason === null) return;
    this.store.run(this.store.archiveDepartment(d.id, reason || undefined)).subscribe({
      error: (err: unknown) => {
        const body = err instanceof HttpErrorResponse ? (err.error as { message?: string; blockers?: Record<string, number> }) : null;
        if (body?.message === 'DEPARTMENT_IN_USE' && body.blockers) this.blocked.set({ name: d.name, blockers: body.blockers });
        else this.store.fail(err);
      },
    });
  }

  restore(d: Dept) {
    this.store.run(this.store.restoreDepartment(d.id)).subscribe({ error: (e) => this.store.fail(e) });
  }
}
