import { Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslationService } from '../../core/i18n/translation.service';
import { PlanItem, RoadmapProject } from '../../core/services/strategy-api.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

export type Zoom = 'month' | 'quarter' | 'year';

export interface DateChange {
  kind: 'plan' | 'project';
  id: string;
  start: Date;
  end: Date;
}

const DAY_MS = 24 * 3600_000;

@Component({
  selector: 'app-roadmap',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './roadmap.component.html',
  styleUrl: './roadmap.component.scss',
  host: { '(window:pointermove)': 'onMove($event)', '(window:pointerup)': 'onUp()', '(window:pointercancel)': 'drag.set(null)' },
})
export class RoadmapComponent {
  private i18n = inject(TranslationService);

  readonly plans = input<PlanItem[]>([]);
  readonly year = input.required<number>();
  /** YYYY-MM-DD in the company time zone */
  readonly today = input.required<string>();

  readonly editPlan = output<PlanItem>();
  readonly editProject = output<RoadmapProject>();
  readonly addPlan = output<void>();
  readonly addProject = output<PlanItem>();
  readonly move = output<{ kind: 'plan' | 'project'; planId: string; id: string; by: -1 | 1 }>();
  readonly changeDates = output<DateChange>();

  readonly zooms: Zoom[] = ['month', 'quarter', 'year'];
  readonly zoom = signal<Zoom>('quarter');
  readonly closed = signal<string[]>([]);
  readonly drag = signal<{ kind: 'plan' | 'project'; id: string; x: number; dx: number; width: number; start: string; end: string } | null>(null);

  readonly range = computed(() => {
    const y = this.year();
    return this.zoom() === 'year' ? { from: +new Date(y - 1, 0, 1), to: +new Date(y + 2, 0, 1) } : { from: +new Date(y, 0, 1), to: +new Date(y + 1, 0, 1) };
  });

  readonly columns = computed(() => {
    const y = this.year();
    if (this.zoom() === 'year') return [y - 1, y, y + 1].map(String);
    if (this.zoom() === 'quarter') return ['Q1', 'Q2', 'Q3', 'Q4'];
    const format = new Intl.DateTimeFormat(this.i18n.lang() === 'en' ? 'en-US' : 'ru-RU', { month: 'short' });
    return Array.from({ length: 12 }, (_, m) => format.format(new Date(y, m, 1)).replace('.', ''));
  });

  readonly currentColumn = computed(() => {
    const at = this.position(+new Date(`${this.today()}T12:00:00`));
    return at === null ? -1 : Math.floor((at / 100) * this.columns().length);
  });

  readonly todayLeft = computed(() => this.position(+new Date(`${this.today()}T12:00:00`)));

  readonly names = computed(() => new Map(this.plans().flatMap((p) => p.projects.map((x) => [x.id, x] as const))));

  bar(kind: 'plan' | 'project', id: string, start: string, end: string) {
    const { from, to } = this.range();
    const d = this.drag();
    const shift = d && d.kind === kind && d.id === id ? this.dragDays(d) * DAY_MS : 0;
    const a = Math.max(from, +new Date(start) + shift);
    const b = Math.min(to, +new Date(end) + shift);
    if (b <= from || a >= to) return null;
    const left = ((a - from) / (to - from)) * 100;
    return { left, width: Math.max(1, ((b - a) / (to - from)) * 100) };
  }

  /** The project starts before the one it depends on has ended. */
  conflict(p: RoadmapProject) {
    const before = p.dependsOnId ? this.names().get(p.dependsOnId) : null;
    return !!before && !before.closed && new Date(before.deadline) > new Date(p.startDate);
  }

  dependency(p: RoadmapProject) {
    return p.dependsOnId ? (this.names().get(p.dependsOnId)?.name ?? '…') : '';
  }

  toggle(id: string) {
    this.closed.update((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  }

  period(start: string, end: string) {
    const f = (d: string) => new Date(d).toLocaleDateString('ru-RU');
    return `${f(start)} – ${f(end)}`;
  }

  onDown(event: PointerEvent, kind: 'plan' | 'project', item: PlanItem | RoadmapProject) {
    if (event.button !== 0) return;
    const lane = (event.currentTarget as HTMLElement).parentElement!;
    const end = 'deadline' in item ? item.deadline : item.endDate;
    this.drag.set({ kind, id: item.id, x: event.clientX, dx: 0, width: lane.clientWidth, start: item.startDate, end });
    event.preventDefault();
  }

  onMove(event: PointerEvent) {
    const d = this.drag();
    if (d) this.drag.set({ ...d, dx: event.clientX - d.x });
  }

  onUp() {
    const d = this.drag();
    if (!d) return;
    this.drag.set(null);
    const days = this.dragDays(d);
    if (days) {
      const shift = (s: string) => new Date(+new Date(s) + days * DAY_MS);
      this.changeDates.emit({ kind: d.kind, id: d.id, start: shift(d.start), end: shift(d.end) });
    } else if (d.kind === 'plan') {
      const plan = this.plans().find((p) => p.id === d.id);
      if (plan) this.editPlan.emit(plan);
    } else {
      const project = this.names().get(d.id);
      if (project) this.editProject.emit(project);
    }
  }

  private dragDays(d: { dx: number; width: number }) {
    if (Math.abs(d.dx) < 5 || !d.width) return 0;
    const { from, to } = this.range();
    return Math.round((d.dx / d.width) * ((to - from) / DAY_MS));
  }

  private position(time: number): number | null {
    const { from, to } = this.range();
    return time < from || time >= to ? null : ((time - from) / (to - from)) * 100;
  }
}
