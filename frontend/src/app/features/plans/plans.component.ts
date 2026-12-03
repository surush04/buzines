import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { JourneyApi, PlanInfo, Plans } from '../../core/services/journey-api.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-plans',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  template: `
    <div class="page">
      <a class="back" routerLink="/">← {{ 'plans.back' | t }}</a>
      <h1>{{ 'plans.title' | t }}</h1>
      @if (need) { <p class="state">{{ 'plans.need' | t }}</p> }
      @if (order(); as o) { <p class="state" [attr.data-s]="o">{{ 'plans.order.' + o | t }}</p> }
      @if (error()) { <p class="state" data-s="FAILED">{{ error() }}</p> }
      @if (data(); as d) {
        <p class="cur">{{ 'plans.current' | t }}: <b>{{ 'plans.name.' + d.current | t }}</b>@if (d.periodEnd) { · {{ 'plans.until' | t }} {{ d.periodEnd.slice(0, 10) }} }</p>
        <div class="grid">
          @for (p of d.plans; track p.code) {
            <div class="plan" [class.on]="p.code === d.current">
              <h2>{{ 'plans.name.' + p.code | t }}</h2>
              <p class="price">
                @if (p.price === 0) { {{ 'plans.free' | t }} }
                @else if (p.price === null) { <small>{{ 'plans.onRequest' | t }}</small> }
                @else { {{ p.price }} {{ d.currency }} <small>/ {{ d.periodDays }} {{ 'plans.days' | t }}</small> }
              </p>
              <ul>
                <li>{{ (p.management ? 'plans.management' : 'plans.assistant') | t }}</li>
                <li>{{ 'plans.companies' | t }}: {{ num(p.companies) }}</li>
                <li>{{ 'plans.employees' | t }}: {{ num(p.employees) }}</li>
                <li>{{ 'plans.branches' | t }}: {{ num(p.branches) }}</li>
                <li>{{ 'plans.ai' | t }}: {{ num(p.aiMessagesPerDay) }}</li>
                <li>{{ 'plans.integrations' | t }}: {{ integrations(p) }}</li>
                <li>{{ 'plans.support' | t }}: {{ 'plans.support.' + p.support | t }}</li>
              </ul>
              @if (p.code !== 'FREE') {
                <button type="button" [disabled]="busy() || p.price === null || !d.paymentsReady" (click)="buy(p)">{{ 'plans.buy' | t }}</button>
                @if (p.price === null || !d.paymentsReady) { <small class="off">{{ 'plans.notReady' | t }}</small> }
              }
            </div>
          }
        </div>
        <p class="note">{{ 'plans.note' | t }}</p>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-height: 100dvh; background: #f7f3ea; color: #1c1915; }
    .page { max-width: 1080px; margin: 0 auto; padding: 28px 20px 48px; }
    .back { font-size: 14px; font-weight: 700; color: #6f675c; }
    h1 { margin: 12px 0 6px; font-size: 30px; font-weight: 800; }
    .cur { margin-bottom: 18px; color: #6f675c; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
    .plan { display: flex; flex-direction: column; padding: 24px; border: 1px solid #eadfce; border-radius: 20px; background: #fff; }
    .plan.on { border-color: #e0a41e; box-shadow: 0 0 0 2px rgba(224, 164, 30, 0.25); }
    h2 { font-size: 18px; font-weight: 800; }
    .price { margin: 8px 0 14px; font-size: 26px; font-weight: 800; }
    .price small { font-size: 14px; font-weight: 600; color: #7d7468; }
    ul { flex: 1; font-size: 14px; }
    li { padding: 6px 0; border-top: 1px solid #f3ebdd; }
    button { margin-top: 16px; padding: 12px; border-radius: 13px; background: linear-gradient(#f3c85a, #e0a41e); font-weight: 800; color: #2a220c; }
    button:disabled { opacity: 0.45; }
    .off { margin-top: 6px; color: #7d7468; }
    .state { margin: 10px 0; padding: 12px 16px; border-radius: 12px; background: #fdf0d0; font-weight: 600; }
    .state[data-s='PAID'] { background: #e2efdc; color: #2f6b1f; }
    .state[data-s='FAILED'] { background: #fdeceb; color: #a3231b; }
    .note { margin-top: 18px; font-size: 13px; color: #7d7468; }
  `,
})
export class PlansComponent implements OnInit {
  private api = inject(JourneyApi);
  private route = inject(ActivatedRoute);
  private i18n = inject(TranslationService);
  private timer?: ReturnType<typeof setInterval>;

  readonly need = this.route.snapshot.queryParamMap.has('need');
  readonly data = signal<Plans | null>(null);
  readonly order = signal<'PENDING' | 'PAID' | 'FAILED' | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  ngOnInit() {
    this.load();
    const id = this.route.snapshot.queryParamMap.get('order');
    if (!id) return;
    // Returning from the payment page proves nothing; wait for the provider's confirmation.
    const check = () =>
      this.api.orderStatus(id).subscribe({
        next: (o) => {
          this.order.set(o.status);
          if (o.status === 'PENDING') return;
          clearInterval(this.timer);
          this.load();
        },
        error: () => clearInterval(this.timer),
      });
    check();
    this.timer = setInterval(check, 3000);
  }

  private load() {
    this.api.plans().subscribe({ next: (d) => this.data.set(d), error: () => this.error.set(this.i18n.t('chat.err.generic')) });
  }

  num(n: number | null) {
    return n ?? '∞';
  }

  integrations(p: PlanInfo) {
    return p.integrations.length ? `${p.integrations.map((x) => this.i18n.t(`plans.int.${x}`)).join(', ')} (${this.i18n.t('plans.soon')})` : '—';
  }

  buy(p: PlanInfo) {
    this.busy.set(true);
    this.error.set('');
    this.api.order(p.code).subscribe({
      next: (o) => (window.location.href = o.checkoutUrl),
      error: () => {
        this.busy.set(false);
        this.error.set(this.i18n.t('plans.notReady'));
      },
    });
  }
}
