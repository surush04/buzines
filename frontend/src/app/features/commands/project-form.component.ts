import { Component, OnInit, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

/** "New project" form of the home page. */
@Component({
  selector: 'app-project-form',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  template: `
    <form (ngSubmit)="save()" class="space-y-4">
      <input [(ngModel)]="form.name" name="name" class="input-field" [placeholder]="'projects.placeholder.name' | t" [attr.aria-label]="'projects.placeholder.name' | t" required />
      <textarea [(ngModel)]="form.description" name="description" class="input-field" rows="2" [placeholder]="'projects.placeholder.description' | t" [attr.aria-label]="'projects.placeholder.description' | t"></textarea>
      <div class="grid gap-3 sm:grid-cols-2">
        <input [(ngModel)]="form.goal" name="goal" maxlength="500" class="input-field" [placeholder]="'project.goal' | t" [attr.aria-label]="'project.goal' | t" />
        <input [(ngModel)]="form.expectedResult" name="expectedResult" maxlength="500" class="input-field" [placeholder]="'project.result' | t" [attr.aria-label]="'project.result' | t" />
        <input [(ngModel)]="form.kpi" name="kpi" maxlength="300" class="input-field" placeholder="KPI" aria-label="KPI" />
        <input [(ngModel)]="form.budget" name="budget" type="number" min="0" step="any" class="input-field" [placeholder]="'project.budget' | t" [attr.aria-label]="'project.budget' | t" />
        <select [(ngModel)]="form.ownerId" name="ownerId" class="input-field" [attr.aria-label]="'rec.responsible' | t">
          <option value="">{{ 'rec.responsible' | t }}: —</option>
          @for (e of employees(); track e.id) { <option [value]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }
        </select>
        <select [(ngModel)]="form.priority" name="priority" class="input-field" [attr.aria-label]="'project.priority' | t">
          @for (p of priorities; track p) { <option [value]="p">{{ 'projects.priority.' + p.toLowerCase() | t }}</option> }
        </select>
        <label class="text-xs opacity-70">{{ 'project.start' | t }}<input [(ngModel)]="form.startDate" name="startDate" type="date" class="input-field mt-1" /></label>
        <label class="text-xs opacity-70">{{ 'project.deadline' | t }}<input [(ngModel)]="form.deadline" name="deadline" type="date" class="input-field mt-1" required /></label>
      </div>
      @if (employees().length) {
        <fieldset class="text-sm">
          <legend class="mb-1 text-xs opacity-70">{{ 'project.team' | t }}</legend>
          @for (e of employees(); track e.id) {
            <label class="mr-3 inline-flex items-center gap-1"><input type="checkbox" [checked]="form.team.includes(e.id)" (change)="toggle(e.id)" />{{ e.firstName }}</label>
          }
        </fieldset>
      }
      @if (error()) { <p class="text-sm text-red-600" role="alert">{{ error() }}</p> }
      <div class="flex gap-3">
        <button type="submit" class="btn-primary" [disabled]="saving() || !form.name.trim() || !form.deadline">{{ 'projects.create' | t }}</button>
        <button type="button" class="btn-secondary" (click)="cancelled.emit()">{{ 'employees.cancel' | t }}</button>
      </div>
    </form>
  `,
})
export class ProjectFormComponent implements OnInit {
  private api = inject(ApiService);
  private companyContext = inject(CompanyContextService);
  private i18n = inject(TranslationService);

  readonly created = output<string>();
  readonly cancelled = output<void>();

  readonly priorities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  readonly employees = signal<any[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');

  form = {
    name: '',
    description: '',
    goal: '',
    expectedResult: '',
    ownerId: '',
    team: [] as string[],
    startDate: '',
    deadline: '',
    budget: null as number | null,
    kpi: '',
    priority: 'MEDIUM',
  };

  ngOnInit() {
    this.companyContext.ensureCompany().subscribe({
      next: (id) => this.api.getEmployees(id).subscribe({ next: (list) => this.employees.set(list) }),
    });
  }

  toggle(id: string) {
    const team = this.form.team;
    this.form.team = team.includes(id) ? team.filter((x) => x !== id) : [...team, id];
  }

  save() {
    const id = this.companyContext.companyId();
    if (!id || this.saving()) return;
    const { name, startDate, deadline, budget, ownerId, goal, expectedResult, kpi, ...rest } = this.form;
    this.saving.set(true);
    this.error.set('');
    this.api
      .createProject(id, {
        ...rest,
        name: name.trim(),
        // The whole last day belongs to the project.
        deadline: new Date(`${deadline}T18:00:00`).toISOString(),
        startDate: startDate ? new Date(`${startDate}T00:00:00`).toISOString() : undefined,
        budget: budget ?? undefined,
        ownerId: ownerId || undefined,
        goal: goal.trim() || undefined,
        expectedResult: expectedResult.trim() || undefined,
        kpi: kpi.trim() || undefined,
      })
      .subscribe({
        next: (project) => this.created.emit(project.id),
        error: (err) => {
          this.saving.set(false);
          const msg = err.error?.message;
          this.error.set(Array.isArray(msg) ? msg.join(', ') : (msg ?? this.i18n.t('finance.error')));
        },
      });
  }
}
