import { Component, computed, input, output } from '@angular/core';
import { Diagnostic } from '../../core/services/journey-api.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-diagnostic-panel',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  template: `
    @switch (session().status) {
      @case ('IN_PROGRESS') {
        <div class="blocks">
          @for (b of session().blocks; track b.block) {
            <span [class.done]="b.done >= b.total" [class.now]="b.block === session().question?.block">{{ 'diag.block.' + b.block | t }} {{ b.done }}/{{ b.total }}</span>
          }
        </div>
      }
      @case ('REVIEW') {
        <div class="card">
          <h3>{{ 'diag.summary' | t }}</h3>
          @for (g of groups(); track g.block) {
            <h4>{{ 'diag.block.' + g.block | t }}</h4>
            @for (a of g.items; track a.key) {
              <div class="line">
                <div>
                  <small>{{ a.question }}</small>
                  <p [class.empty]="!a.text">
                    {{ a.status === 'UNKNOWN' ? ('diag.unknown' | t) : a.text || ('diag.noData' | t) }}
                    @if (a.status === 'NEEDS_CONFIRMATION') { <em>{{ 'diag.check' | t }}</em> }
                  </p>
                </div>
                <button type="button" [disabled]="busy()" [attr.aria-label]="'diag.fix' | t" (click)="edit.emit(a.key)"><app-icon name="pencil" /></button>
              </div>
            }
          }
          <h4>{{ 'diag.sources' | t }}</h4>
          <p>{{ 'diag.sourceAnswers' | t }}@for (d of session().documents; track d.id) {, {{ d.name }}}</p>
          @if (missing().length) {
            <h4>{{ 'diag.missing' | t }}</h4>
            <ul>@for (m of missing(); track m.key) { <li>{{ m.question }}</li> }</ul>
          }
          <p class="hint">{{ 'diag.fixHint' | t }}</p>
          <button type="button" class="gold" [disabled]="busy()" (click)="confirm.emit()">{{ 'diag.confirm' | t }}</button>
        </div>
      }
      @case ('ANALYZING') { <div class="card"><h3>{{ 'diag.analyzing' | t }}</h3><p class="hint">{{ 'diag.mayClose' | t }}</p><div class="stages">
        @for (s of session().stages; track s.key) {
          <div [attr.data-s]="s.status"><i></i>{{ 'diag.stage.' + s.key | t }}<b>{{ 'diag.st.' + s.status | t }}</b></div>
        }
      </div></div> }
      @case ('ANALYSIS_FAILED') {
        <div class="card">
          <h3>{{ 'diag.failed' | t }}</h3>
          <p class="hint">{{ 'diag.failedHint' | t }}</p>
          <div class="stages">
            @for (s of session().stages; track s.key) {
              <div [attr.data-s]="s.status"><i></i>{{ 'diag.stage.' + s.key | t }}<b>{{ 'diag.st.' + s.status | t }}</b></div>
            }
          </div>
          <div class="row">
            <button type="button" class="gold" [disabled]="busy()" (click)="retry.emit()">{{ 'diag.retry' | t }}</button>
            <button type="button" class="plain" [disabled]="busy()" (click)="reopen.emit()">{{ 'diag.fix' | t }}</button>
          </div>
        </div>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .blocks { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .blocks span { padding: 4px 10px; border-radius: 8px; background: #efe6d6; font-size: 12px; font-weight: 600; color: #6f675c; }
    .blocks .done { background: #e2efdc; color: #2f6b1f; }
    .blocks .now { background: #1c1915; color: #fff; }
    .card { padding: 22px; border: 1px solid #eadfce; border-radius: 18px; background: #fff; font-size: 14px; }
    h3 { font-size: 18px; font-weight: 800; }
    h4 { margin: 18px 0 6px; font-weight: 800; color: #96690b; }
    .line { display: flex; gap: 10px; padding: 8px 0; border-bottom: 1px solid #f3ebdd; }
    .line > div { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .line button { padding: 6px; color: #8a8175; }
    .line app-icon { width: 16px; height: 16px; }
    small { color: #7d7468; }
    .empty { color: #a3231b; }
    em { padding: 2px 7px; border-radius: 6px; background: #fdf0d0; font-size: 12px; font-style: normal; color: #8a5c00; }
    ul { padding-left: 18px; list-style: disc; }
    .hint { margin: 12px 0; color: #6f675c; }
    .row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
    .gold, .plain { padding: 11px 20px; border-radius: 13px; font-weight: 700; }
    .gold { background: linear-gradient(#f3c85a, #e0a41e); color: #2a220c; }
    .plain { border: 1px solid #eadfce; }
    button:disabled { opacity: 0.5; }
    .stages div { display: flex; align-items: center; gap: 10px; padding: 8px 0; color: #8a8175; }
    .stages b { margin-left: auto; font-size: 12px; font-weight: 600; }
    .stages i { width: 11px; height: 11px; border: 2px solid #d8cbb5; border-radius: 50%; }
    .stages [data-s='DONE'] { color: #1c1915; }
    .stages [data-s='DONE'] i { border-color: #4b9133; background: #4b9133; }
    .stages [data-s='RUNNING'] { font-weight: 700; color: #1c1915; }
    .stages [data-s='RUNNING'] i { border-color: #e0a41e; background: #f3c85a; }
    .stages [data-s='FAILED'] { color: #a3231b; }
    .stages [data-s='FAILED'] i { border-color: #a3231b; background: #a3231b; }
  `,
})
export class DiagnosticPanelComponent {
  readonly session = input.required<Diagnostic>();
  readonly busy = input(false);
  readonly confirm = output<void>();
  readonly edit = output<string>();
  readonly retry = output<void>();
  readonly reopen = output<void>();

  readonly groups = computed(() => {
    const s = this.session();
    return s.blocks.map((b) => ({ block: b.block, items: s.summary.filter((a) => a.block === b.block) })).filter((g) => g.items.length);
  });
  readonly missing = computed(() => this.session().summary.filter((a) => a.status === 'SKIPPED' || a.status === 'UNKNOWN'));
}
