import { Component, OnInit, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

export interface FormField {
  key: string;
  label: string;
  type: 'text' | 'area' | 'date' | 'number' | 'select' | 'checks';
  required?: boolean;
  wide?: boolean;
  options?: { value: string; label: string }[];
  /** Shown only when another field has one of these values. */
  when?: { key: string; values: string[] };
}

export type FormValue = Record<string, any>;

/** One form for strategies, goals, plans and roadmap projects; the fields describe the difference. */
@Component({
  selector: 'app-entity-form',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  template: `
    <form (ngSubmit)="submit()">
      <div class="fields">
        @for (f of fields(); track f.key) {
          @if (visible(f)) {
            <label [class.wide]="f.wide || f.type === 'area' || f.type === 'checks'">
              <span>{{ f.label | t }}{{ f.required ? ' *' : '' }}</span>
              @switch (f.type) {
                @case ('area') { <textarea class="input-field" rows="2" [name]="f.key" [(ngModel)]="value[f.key]"></textarea> }
                @case ('select') {
                  <select class="input-field" [name]="f.key" [(ngModel)]="value[f.key]">
                    @for (o of f.options; track o.value) { <option [value]="o.value">{{ o.label }}</option> }
                  </select>
                }
                @case ('checks') {
                  <span class="checks">
                    @for (o of f.options; track o.value) {
                      <label class="check"><input type="checkbox" [checked]="has(f.key, o.value)" (change)="toggle(f.key, o.value)" />{{ o.label }}</label>
                    } @empty { <small>—</small> }
                  </span>
                }
                @default { <input class="input-field" [type]="f.type" [name]="f.key" step="any" [(ngModel)]="value[f.key]" /> }
              }
            </label>
          }
        }
      </div>
      <ng-content />
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="buttons">
        <button type="submit" class="btn-primary" [disabled]="busy() || !valid()">{{ 'finance.save' | t }}</button>
        <button type="button" class="btn-secondary" (click)="cancelled.emit()">{{ 'employees.cancel' | t }}</button>
      </div>
    </form>
  `,
  styles: `
    .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; }
    .fields > label > span:first-child { display: block; margin-bottom: 3px; opacity: 0.65; font-size: 12px; }
    .wide { grid-column: 1 / -1; }
    .checks { display: flex; flex-wrap: wrap; gap: 5px 14px; font-size: 13px; }
    .check { display: inline-flex; align-items: center; gap: 5px; }
    .error { margin: 10px 0 0; color: #dc2323; font-size: 13px; }
    .buttons { display: flex; gap: 10px; margin-top: 16px; }
    @media (max-width: 560px) { .fields { grid-template-columns: 1fr; } }
  `,
})
export class EntityFormComponent implements OnInit {
  readonly fields = input.required<FormField[]>();
  readonly initial = input<FormValue>({});
  readonly busy = input(false);
  readonly error = input('');
  readonly saved = output<FormValue>();
  readonly cancelled = output<void>();

  value: FormValue = {};
  private readonly touched = signal(false);

  ngOnInit() {
    this.value = structuredClone(this.initial());
  }

  /** Replaces the values of some fields, for example from an AI draft. */
  patch(values: FormValue) {
    Object.assign(this.value, values);
    this.touched.set(true);
  }

  visible(f: FormField) {
    return !f.when || f.when.values.includes(this.value[f.when.key]);
  }

  valid() {
    return this.fields().every((f) => {
      if (!f.required || !this.visible(f)) return true;
      const v = this.value[f.key];
      return Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && String(v).trim() !== '';
    });
  }

  has(key: string, option: string) {
    return (this.value[key] ?? []).includes(option);
  }

  toggle(key: string, option: string) {
    const list: string[] = this.value[key] ?? [];
    this.value[key] = list.includes(option) ? list.filter((x) => x !== option) : [...list, option];
  }

  submit() {
    if (this.valid() && !this.busy()) this.saved.emit(structuredClone(this.value));
  }
}
