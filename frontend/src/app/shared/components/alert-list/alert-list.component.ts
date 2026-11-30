import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CompanyAlert } from '../../../core/services/api.service';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
  selector: 'app-alert-list',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  template: `
    @for (a of alerts(); track $index) {
      <a [routerLink]="path(a.link)" [queryParams]="query(a.link)" [class]="a.severity">
        <small>{{ 'alert.kind.' + a.kind | t }}</small>
        {{ 'alert.' + a.code | t: a.params }}
      </a>
    } @empty {
      <p>{{ 'alert.none' | t }}</p>
    }
  `,
  styles: `
    :host { display: grid; gap: 7px; font-size: 13px; line-height: 1.35; }
    a { display: block; padding: 8px 11px; border-left: 3px solid #b9bac1; border-radius: 9px; background: rgba(128, 130, 140, 0.09); overflow-wrap: anywhere; }
    a:hover { background: rgba(128, 130, 140, 0.16); }
    a:focus-visible { outline: 2px solid #c99a41; }
    a.high { border-left-color: #dc2323; }
    a.medium { border-left-color: #e0a41e; }
    small { display: block; opacity: 0.65; font-size: 11px; }
    p { margin: 0; opacity: 0.65; }
  `,
})
export class AlertListComponent {
  readonly alerts = input.required<CompanyAlert[]>();

  path(link: string) {
    return link.split('?')[0];
  }

  query(link: string) {
    return Object.fromEntries(new URLSearchParams(link.split('?')[1] ?? ''));
  }
}
