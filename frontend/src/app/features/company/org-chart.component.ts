import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslationService } from '../../core/i18n/translation.service';
import { CompanyStore, Dept, Emp, History, fullName, initials } from './company-store';

interface Node {
  key: string;
  kind: 'owner' | 'person' | 'dept' | 'company';
  person?: Emp;
  dept?: Dept;
  children: Node[];
}

/** "Org structure": the visual hierarchy, its edit mode and its history. */
@Component({
  selector: 'app-co-org-chart',
  standalone: true,
  imports: [DatePipe, FormsModule, NgTemplateOutlet, TranslatePipe, IconComponent],
  styleUrl: './org-chart.component.scss',
  template: `
    <ng-template #tree let-n>
      <li>
        <div
          class="node"
          [class]="'node ' + n.kind"
          [class.match]="isMatch(n)"
          [class.moved]="isMoved(n)"
          [class.target]="dropKey() === n.key"
          [attr.draggable]="editing() && (n.kind === 'person' || n.kind === 'dept')"
          (dragstart)="dragStart($event, n)"
          (dragend)="dragKey.set(null); dropKey.set(null)"
          (dragover)="dragOver($event, n)"
          (dragleave)="dropKey.set(null)"
          (drop)="drop($event, n)"
        >
          @switch (n.kind) {
            @case ('person') {
              <button type="button" class="card-btn" (click)="store.profileId.set(n.person.id)">
                <span class="avatar">@if (n.person.photoUrl) { <img [src]="n.person.photoUrl" alt="" /> } @else { {{ initial(n.person) }} }</span>
                <b>{{ name(n.person) }}</b>
                <span class="role">{{ store.title(n.person) }}</span>
                @if (store.dept(n.person.departmentId); as d) { <span class="chip">{{ d.name }}</span> }
                <span class="meta">
                  @if (managerOf(n.person); as m) { <span title="{{ 'co.f.manager' | t }}">↑ {{ m }}</span> }
                  @if (n.person.reportsCount) { <span class="chip gold">{{ 'co.reports' | t: { n: n.person.reportsCount } }}</span> }
                  @if (n.person.status !== 'ACTIVE') { <span class="chip">{{ 'co.status.' + n.person.status | t }}</span> }
                </span>
              </button>
            }
            @case ('dept') {
              <div class="card-btn">
                <span class="chip">{{ 'co.kind.' + n.dept.kind | t }}</span>
                <b>{{ n.dept.name }}</b>
                <span class="role">{{ store.emp(n.dept.managerId) ? name(store.emp(n.dept.managerId)) : ('co.noHead' | t) }}</span>
                <span class="chip gold">{{ 'co.people' | t: { n: n.dept.employeeCount } }}</span>
              </div>
            }
            @case ('owner') {
              <div class="card-btn"><span class="avatar">★</span><b>{{ ownerName() }}</b><span class="role">{{ 'co.owner' | t }}</span></div>
            }
            @default {
              <div class="card-btn"><span class="avatar">{{ (store.overview()?.company?.name ?? '?')[0] }}</span><b>{{ store.overview()?.company?.name }}</b><span class="role">{{ 'co.tab.departments' | t }}</span></div>
            }
          }
          @if (n.children.length) {
            <button type="button" class="fold" [attr.aria-label]="'co.fold' | t" (click)="fold(n.key)">{{ collapsed().has(n.key) && !query() ? '+' + n.children.length : '−' }}</button>
          }
        </div>
        @if (n.children.length && (!collapsed().has(n.key) || query())) {
          <ul>
            @for (c of n.children; track c.key) { <ng-container *ngTemplateOutlet="tree; context: { $implicit: c }" /> }
          </ul>
        }
      </li>
    </ng-template>

    <div class="wrap" [class.full]="full()">
      <div class="toolbar no-print">
        <div class="row">
          <button type="button" class="btn" [class.on]="view() === 'people'" (click)="view.set('people')"><app-icon name="users" />{{ 'co.view.people' | t }}</button>
          <button type="button" class="btn" [class.on]="view() === 'departments'" (click)="view.set('departments')"><app-icon name="layers" />{{ 'co.view.departments' | t }}</button>
        </div>
        <span class="grow"></span>
        @if (store.canEdit() && !editing()) {
          <button type="button" class="btn gold" (click)="store.open({ kind: 'employee' })"><app-icon name="plus" />{{ 'co.addEmployee' | t }}</button>
          <button type="button" class="btn" (click)="store.open({ kind: 'position', item: null })"><app-icon name="plus" />{{ 'co.addPosition' | t }}</button>
          <button type="button" class="btn" (click)="store.open({ kind: 'department', item: null })"><app-icon name="plus" />{{ 'co.addDepartment' | t }}</button>
          <button type="button" class="btn" (click)="startEdit()"><app-icon name="pencil" />{{ 'co.editOrg' | t }}</button>
        }
        @if (editing()) {
          <span class="chip gold">{{ 'co.pending' | t: { n: pendingCount() } }}</span>
          <button type="button" class="btn primary" [disabled]="!pendingCount() || busy()" (click)="save()">{{ 'co.saveChanges' | t }}</button>
          <button type="button" class="btn" (click)="cancel()">{{ 'co.cancelChanges' | t }}</button>
        }
        <button type="button" class="btn" (click)="toggleFull()"><app-icon [name]="full() ? 'close' : 'upRight'" />{{ (full() ? 'co.exitFull' : 'co.fullView') | t }}</button>
        @if (store.canEdit()) { <button type="button" class="btn" (click)="openHistory()"><app-icon name="clock" />{{ 'co.history' | t }}</button> }
      </div>

      @if (editing()) { <p class="note no-print">{{ (view() === 'people' ? 'co.editHint' : 'co.editHintDept') | t }}</p> }

      <div class="toolbar no-print filters">
        <input class="search" type="search" [placeholder]="'co.searchPeople' | t" [ngModel]="query()" (ngModelChange)="query.set($event)" (keydown.enter)="scrollToMatch()" />
        @if (view() === 'people') {
          <select class="search" style="max-width: 220px" [ngModel]="deptFilter()" (ngModelChange)="deptFilter.set($event)">
            <option [ngValue]="null">{{ 'co.allDepartments' | t }}</option>
            @for (d of store.departments(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }
          </select>
          <label class="check" style="margin: 0"><input type="checkbox" [ngModel]="leadersOnly()" (ngModelChange)="leadersOnly.set($event)" />{{ 'co.leadersOnly' | t }}</label>
        }
        <span class="grow"></span>
        <button type="button" class="btn icon" [attr.aria-label]="'co.zoomOut' | t" (click)="zoomBy(-0.1)">−</button>
        <span class="small muted">{{ zoomPct() }}%</span>
        <button type="button" class="btn icon" [attr.aria-label]="'co.zoomIn' | t" (click)="zoomBy(0.1)">+</button>
        <button type="button" class="btn" (click)="expandAll()">{{ 'co.expandAll' | t }}</button>
        <button type="button" class="btn" (click)="collapseAll()">{{ 'co.collapseAll' | t }}</button>
        <button type="button" class="btn" (click)="print()"><app-icon name="report" />PDF</button>
      </div>

      <div class="canvas printable" #canvas (pointerdown)="panStart($event)" (pointermove)="panMove($event)" (pointerup)="panEnd()" (pointerleave)="panEnd()">
        @if (store.org()) {
          <div class="tree" [style.zoom]="zoom()">
            <ul><ng-container *ngTemplateOutlet="tree; context: { $implicit: root() }" /></ul>
          </div>
        } @else {
          <p class="empty">{{ 'co.loading' | t }}</p>
        }
      </div>

      @if (outside().length && !full()) {
        <section class="card no-print" style="margin-top: 14px">
          <div class="card-head"><h2>{{ 'co.outside' | t }}</h2></div>
          <ul class="list">
            @for (e of outside(); track e.id) {
              <li>
                <span class="avatar">{{ initial(e) }}</span>
                <span class="grow"><b>{{ name(e) }}</b><br /><span class="small muted">{{ e.role }} · {{ 'co.status.' + e.status | t }}</span></span>
                @if (store.canEdit()) { <button type="button" class="btn" (click)="reactivate(e)">{{ 'co.reactivate' | t }}</button> }
                <button type="button" class="btn" (click)="store.profileId.set(e.id)">{{ 'co.open' | t }}</button>
              </li>
            }
          </ul>
        </section>
      }
    </div>

    @if (history(); as h) {
      <div class="panel-back" (click)="history.set(null)"></div>
      <aside class="panel" style="width: min(560px, 100vw)">
        <button type="button" class="x btn icon" [attr.aria-label]="'co.close' | t" (click)="history.set(null)"><app-icon name="close" /></button>
        <h3>{{ 'co.history' | t }}</h3>
        <h4>{{ 'co.changes' | t }}</h4>
        <ul class="list">
          @for (e of h.events; track e.id) {
            <li style="display: block">
              <div class="spread"><b>{{ 'co.act.' + e.action | t }}</b><span class="small muted">{{ e.createdAt | date: 'dd.MM.yyyy HH:mm' }}</span></div>
              <p>{{ e.summary }}</p>
              @if (e.before || e.after) { <p class="small muted">{{ describe(e.before) }} → {{ describe(e.after) }}</p> }
              @if (e.reason) { <p class="small">{{ 'co.f.reason' | t }}: {{ e.reason }}</p> }
              @if (e.effectiveAt) { <p class="small">{{ 'co.f.effective' | t }}: {{ e.effectiveAt | date: 'dd.MM.yyyy' }}</p> }
              <p class="small muted">{{ e.actor ?? '—' }}</p>
            </li>
          } @empty { <li class="muted">{{ 'co.noHistory' | t }}</li> }
        </ul>
        <h4>{{ 'co.versions' | t }}</h4>
        <p class="small muted">{{ 'co.versionsHint' | t }}</p>
        <ul class="list">
          @for (v of h.snapshots; track v.id) {
            <li>
              <span class="grow"><b>{{ v.createdAt | date: 'dd.MM.yyyy HH:mm' }}</b><br /><span class="small muted">{{ 'co.before' | t }}: {{ v.summary }}</span></span>
              @if (store.isOwner()) { <button type="button" class="btn" [disabled]="busy()" (click)="restore(v.id)">{{ 'co.restore' | t }}</button> }
            </li>
          } @empty { <li class="muted">{{ 'co.noHistory' | t }}</li> }
        </ul>
      </aside>
    }
  `,
})
export class OrgChartComponent {
  readonly store = inject(CompanyStore);
  private i18n = inject(TranslationService);
  private canvas = viewChild<ElementRef<HTMLElement>>('canvas');

  readonly view = signal<'people' | 'departments'>('people');
  readonly editing = signal(false);
  readonly full = signal(false);
  readonly busy = signal(false);
  readonly zoom = signal(1);
  readonly query = signal('');
  readonly deptFilter = signal<string | null>(null);
  readonly leadersOnly = signal(false);
  readonly collapsed = signal(new Set<string>());
  readonly history = signal<History | null>(null);
  /** Unsaved moves of the edit mode: id → new manager / parent department */
  readonly pendingPeople = signal(new Map<string, string | null>());
  readonly pendingDepts = signal(new Map<string, string | null>());
  readonly dragKey = signal<string | null>(null);
  readonly dropKey = signal<string | null>(null);
  readonly name = fullName;
  readonly initial = initials;
  private pan: { x: number; y: number; left: number; top: number } | null = null;

  readonly zoomPct = computed(() => Math.round(this.zoom() * 100));
  readonly pendingCount = computed(() => this.pendingPeople().size + this.pendingDepts().size);
  readonly ownerName = computed(() => fullName(this.store.org()?.owner));
  readonly outside = computed(() => (this.store.org()?.employees ?? []).filter((e) => !e.active));

  /** Managers with the unsaved moves applied. */
  readonly managers = computed(() => {
    const map = new Map(this.store.people().map((e) => [e.id, e.managerId]));
    for (const [id, m] of this.pendingPeople()) map.set(id, m);
    return map;
  });

  readonly parents = computed(() => {
    const map = new Map(this.store.departments().map((d) => [d.id, d.parentId]));
    for (const [id, p] of this.pendingDepts()) map.set(id, p);
    return map;
  });

  readonly heads = computed(() => new Set(this.store.departments().map((d) => d.managerId).filter((x): x is string => !!x)));

  readonly root = computed<Node>(() => (this.view() === 'people' ? this.peopleTree() : this.deptTree()));

  private peopleTree(): Node {
    const people = this.store.people();
    const managers = this.managers();
    const filter = this.deptFilter();
    const leaders = this.leadersOnly();
    const reports = new Map<string, number>();
    for (const [, m] of managers) if (m) reports.set(m, (reports.get(m) ?? 0) + 1);
    const shown = new Set(
      people
        .filter((e) => (!filter || e.departmentId === filter) && (!leaders || (reports.get(e.id) ?? 0) > 0 || this.heads().has(e.id)))
        .map((e) => e.id),
    );
    const live = new Set(people.map((e) => e.id));
    // A hidden or missing manager is skipped: the card hangs under the nearest shown one.
    const parentOf = (id: string): string | null => {
      const seen = new Set<string>();
      let cur = managers.get(id) ?? null;
      while (cur && !seen.has(cur)) {
        if (shown.has(cur)) return cur;
        seen.add(cur);
        cur = live.has(cur) ? (managers.get(cur) ?? null) : null;
      }
      return null;
    };
    const nodes = new Map<string, Node>();
    for (const e of people) if (shown.has(e.id)) nodes.set(e.id, { key: e.id, kind: 'person', person: { ...e, reportsCount: reports.get(e.id) ?? 0 }, children: [] });
    const owner: Node = { key: 'owner', kind: 'owner', children: [] };
    for (const [id, node] of nodes) {
      const p = parentOf(id);
      (p && nodes.has(p) ? nodes.get(p)!.children : owner.children).push(node);
    }
    return owner;
  }

  private deptTree(): Node {
    const parents = this.parents();
    const nodes = new Map<string, Node>(this.store.departments().map((d) => [d.id, { key: d.id, kind: 'dept', dept: d, children: [] } as Node]));
    const top: Node = { key: 'company', kind: 'company', children: [] };
    for (const [id, node] of nodes) {
      const p = parents.get(id);
      (p && nodes.has(p) ? nodes.get(p)!.children : top.children).push(node);
    }
    return top;
  }

  managerOf(e: Emp) {
    const m = this.store.emp(this.managers().get(e.id) ?? null);
    return m ? fullName(m) : null;
  }

  isMatch(n: Node) {
    const q = this.query().trim().toLowerCase();
    if (!q) return false;
    const text = n.person ? `${fullName(n.person)} ${this.store.title(n.person)} ${n.person.email}` : (n.dept?.name ?? '');
    return text.toLowerCase().includes(q);
  }

  isMoved(n: Node) {
    return this.pendingPeople().has(n.key) || this.pendingDepts().has(n.key);
  }

  scrollToMatch() {
    setTimeout(() => this.canvas()?.nativeElement.querySelector('.match')?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }));
  }

  fold(key: string) {
    const next = new Set(this.collapsed());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.collapsed.set(next);
  }

  expandAll() {
    this.collapsed.set(new Set());
  }

  collapseAll() {
    const keys = new Set<string>();
    const walk = (n: Node, depth: number) => {
      if (depth >= 1 && n.children.length) keys.add(n.key);
      n.children.forEach((c) => walk(c, depth + 1));
    };
    walk(this.root(), 0);
    this.collapsed.set(keys);
  }

  zoomBy(d: number) {
    this.zoom.set(Math.min(1.6, Math.max(0.3, Math.round((this.zoom() + d) * 10) / 10)));
  }

  toggleFull() {
    this.full.set(!this.full());
  }

  print() {
    window.print();
  }

  // Drag the empty canvas to move around a large chart.
  panStart(ev: PointerEvent) {
    const el = this.canvas()?.nativeElement;
    if (!el || this.editing() || (ev.target as HTMLElement).closest('.node')) return;
    this.pan = { x: ev.clientX, y: ev.clientY, left: el.scrollLeft, top: el.scrollTop };
  }

  panMove(ev: PointerEvent) {
    const el = this.canvas()?.nativeElement;
    if (!el || !this.pan) return;
    el.scrollLeft = this.pan.left - (ev.clientX - this.pan.x);
    el.scrollTop = this.pan.top - (ev.clientY - this.pan.y);
  }

  panEnd() {
    this.pan = null;
  }

  // ─── Edit mode ─────────────────────────────────────────────────────────────

  startEdit() {
    this.editing.set(true);
    this.leadersOnly.set(false);
    this.deptFilter.set(null);
  }

  dragStart(ev: DragEvent, n: Node) {
    if (!this.editing()) return;
    this.dragKey.set(n.key);
    ev.dataTransfer?.setData('text/plain', n.key);
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
  }

  /** A card may go under another card of the same view, but never under itself or its own subordinates. */
  private canDrop(target: Node): boolean {
    const key = this.dragKey();
    if (!key || key === target.key) return false;
    if (this.view() === 'people') {
      if (target.kind !== 'person' && target.kind !== 'owner') return false;
      return target.kind === 'owner' || !this.store.descendants(key, this.managers()).has(target.key);
    }
    if (target.kind !== 'dept' && target.kind !== 'company') return false;
    if (target.kind === 'company') return true;
    const below = this.store.descendants(key, this.parents());
    return !below.has(target.key);
  }

  dragOver(ev: DragEvent, n: Node) {
    if (!this.canDrop(n)) return;
    ev.preventDefault();
    this.dropKey.set(n.key);
  }

  drop(ev: DragEvent, n: Node) {
    ev.preventDefault();
    const key = this.dragKey();
    const allowed = this.canDrop(n);
    this.dropKey.set(null);
    this.dragKey.set(null);
    if (!key || !allowed) return;
    const parent = n.kind === 'owner' || n.kind === 'company' ? null : n.key;
    if (this.view() === 'people') {
      const original = this.store.emp(key)?.managerId ?? null;
      const next = new Map(this.pendingPeople());
      if (original === parent) next.delete(key);
      else next.set(key, parent);
      this.pendingPeople.set(next);
    } else {
      const original = this.store.dept(key)?.parentId ?? null;
      const next = new Map(this.pendingDepts());
      if (original === parent) next.delete(key);
      else next.set(key, parent);
      this.pendingDepts.set(next);
    }
  }

  cancel() {
    this.pendingPeople.set(new Map());
    this.pendingDepts.set(new Map());
    this.editing.set(false);
  }

  save() {
    const body = {
      employees: [...this.pendingPeople()].map(([id, managerId]) => ({ id, managerId })),
      departments: [...this.pendingDepts()].map(([id, parentId]) => ({ id, parentId })),
    };
    this.busy.set(true);
    this.store.run(this.store.batch(body)).subscribe({
      next: () => this.cancel(),
      error: (e) => {
        this.store.fail(e);
        this.busy.set(false);
      },
      complete: () => this.busy.set(false),
    });
  }

  // ─── History ───────────────────────────────────────────────────────────────

  openHistory() {
    this.store.history().subscribe({ next: (h) => this.history.set(h), error: (e) => this.store.fail(e) });
  }

  describe(v: unknown): string {
    if (v === null || v === undefined) return '—';
    if (typeof v !== 'object') return String(v);
    return Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== null && x !== undefined && typeof x !== 'object')
      .map(([k, x]) => {
        const label = this.i18n.t('co.k.' + k);
        return `${label === 'co.k.' + k ? k : label}: ${x}`;
      })
      .join(', ') || '—';
  }

  restore(id: string) {
    if (!confirm(this.i18n.t('co.restoreConfirm'))) return;
    this.busy.set(true);
    this.store.run(this.store.restore(id), () => this.openHistory(), 'co.restored').subscribe({
      error: (e) => {
        this.store.fail(e);
        this.busy.set(false);
      },
      complete: () => this.busy.set(false),
    });
  }

  reactivate(e: Emp) {
    this.store.run(this.store.reactivate(e.id)).subscribe({ error: (err) => this.store.fail(err) });
  }
}
