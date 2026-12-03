import { Component, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslationService } from '../../core/i18n/translation.service';
import { APP_LANGS, type AppLang } from '../../core/i18n/translations';
import { IconComponent, type IconName } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

type Menu = 'product' | 'solutions' | 'lang';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink, TranslatePipe, IconComponent],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.scss',
})
export class LandingComponent {
  readonly i18n = inject(TranslationService);
  readonly langs = APP_LANGS;
  readonly openMenu = signal<Menu | null>(null);
  readonly notice = signal(false);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  readonly dropdowns: { id: Menu; key: string; items: string[] }[] = [
    { id: 'product', key: 'landing.nav.product', items: ['auth.feat.analysis', 'auth.feat.team', 'auth.feat.process'] },
    { id: 'solutions', key: 'landing.nav.solutions', items: ['auth.feat.finance', 'auth.feat.marketing', 'auth.feat.growth'] },
  ];
  readonly links = ['landing.nav.cases', 'landing.nav.pricing', 'landing.nav.about'];

  readonly cards: { key: string; icon: IconName; cls: string }[] = [
    { key: 'auth.feat.analysis', icon: 'bars', cls: 'c1' },
    { key: 'auth.feat.team', icon: 'users', cls: 'c2' },
    { key: 'auth.feat.process', icon: 'layers', cls: 'c3' },
    { key: 'auth.feat.finance', icon: 'coins', cls: 'c4' },
    { key: 'auth.feat.marketing', icon: 'megaphone', cls: 'c5' },
    { key: 'auth.feat.growth', icon: 'growth', cls: 'c6' },
  ];

  readonly benefits: { icon: IconName; top: string; bottom: string }[] = [
    { icon: 'bolt', top: 'landing.benefit.less', bottom: 'landing.benefit.routine' },
    { icon: 'bars', top: 'landing.benefit.higher', bottom: 'landing.benefit.profit' },
    { icon: 'clock', top: 'landing.benefit.more', bottom: 'landing.benefit.time' },
  ];

  readonly stats: { icon: IconName; value: string; key: string }[] = [
    { icon: 'building', value: '500+', key: 'landing.stat.companies' },
    { icon: 'users', value: '12 000+', key: 'landing.stat.users' },
    { icon: 'growth', value: '+27%', key: 'landing.stat.profit' },
    { icon: 'clock', value: '−40%', key: 'landing.stat.costs' },
  ];

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.noticeTimer));
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeMenus() {
    this.openMenu.set(null);
  }

  toggle(menu: Menu, event: Event) {
    event.stopPropagation();
    this.openMenu.update((m) => (m === menu ? null : menu));
  }

  setLang(lang: AppLang) {
    this.i18n.setLang(lang);
  }

  /** These sections have no content yet. */
  showSoon() {
    this.notice.set(true);
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(false), 2500);
  }
}
