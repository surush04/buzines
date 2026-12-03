import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService, ThemeService } from '../../../core/services/auth.service';
import { CompanyContextService } from '../../../core/services/company-context.service';
import { JourneyApi } from '../../../core/services/journey-api.service';
import { TranslationService } from '../../../core/i18n/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IconComponent, IconName } from '../icon/icon.component';
import { LanguageSwitcherComponent } from '../language-switcher/language-switcher.component';

interface NavItem {
  path: string;
  query?: Record<string, string>;
  label: string;
  icon: IconName;
}

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe, IconComponent, LanguageSwitcherComponent],
  templateUrl: './layout.component.html',
  styleUrl: './layout.component.scss',
  host: { '(document:keydown.escape)': 'menuOpen.set(false); sidebarOpen.set(false)' },
})
export class LayoutComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly companyContext = inject(CompanyContextService);
  readonly i18n = inject(TranslationService);
  private router = inject(Router);
  private journey = inject(JourneyApi);

  readonly demo = signal(false);
  readonly sidebarOpen = signal(false);
  readonly menuOpen = signal(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** The home page brings its own header and a full-height chat column. */
  readonly isHome = computed(() => this.url().split('?')[0] === '/commands');

  readonly navItems = computed<NavItem[]>(() => {
    const t = (key: string) => this.i18n.t(key);
    return [
      { path: '/chat', label: 'AI Assistant', icon: 'star' },
      { path: '/commands', label: t('nav.commands'), icon: 'home' },
      { path: '/strategy', label: t('nav.strategy'), icon: 'flag' },
      { path: '/ai-manager', label: t('nav.goals'), icon: 'target' },
      { path: '/company', label: t('nav.company'), icon: 'org' },
      { path: '/employees', label: t('nav.employees'), icon: 'users' },
      { path: '/finance', label: t('nav.finance'), icon: 'wallet' },
      { path: '/dashboard', label: t('nav.analytics'), icon: 'bars' },
      { path: '/reports', label: t('nav.reports'), icon: 'report' },
      { path: '/os', query: { tab: 'integrations' }, label: t('nav.integrations'), icon: 'link' },
      { path: '/settings', label: t('nav.settings'), icon: 'gear' },
    ];
  });

  readonly initials = computed(() => {
    const u = this.auth.user();
    return u ? `${u.firstName[0] ?? ''}${u.lastName[0] ?? ''}`.toUpperCase() : '?';
  });

  readonly roleLabel = computed(() => {
    const role = this.auth.user()?.role ?? '';
    const key = `role.${role}`;
    const label = this.i18n.t(key);
    return label === key ? role : label;
  });

  ngOnInit() {
    this.i18n.syncLangToBackend();
    this.companyContext.ensureCompany().subscribe({
      next: (id) => this.journey.organization(id).subscribe({ next: (o) => this.demo.set(!o.managed), error: () => {} }),
      error: () => {},
    });
  }

  switchCompany(id: string) {
    this.companyContext.select(id);
    window.location.href = '/commands';
  }

  logout() {
    this.companyContext.clear();
    this.auth.logout();
  }
}
