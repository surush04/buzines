import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { ChatAttachment, ChatMessage, ChatSettings, Conversation, ConversationRow, Diagnostic, JourneyApi, UserNotice } from '../../core/services/journey-api.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { LanguageSwitcherComponent } from '../../shared/components/language-switcher/language-switcher.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DiagnosticPanelComponent } from './diagnostic-panel.component';
import { ProposalComponent } from './proposal.component';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, IconComponent, LanguageSwitcherComponent, DiagnosticPanelComponent, ProposalComponent],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent implements OnInit {
  private api = inject(JourneyApi);
  private auth = inject(AuthService);
  private router = inject(Router);
  private company = inject(CompanyContextService);
  readonly i18n = inject(TranslationService);
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly rows = signal<ConversationRow[]>([]);
  readonly active = signal<Conversation | null>(null);
  readonly session = signal<Diagnostic | null>(null);
  readonly notices = signal<UserNotice[]>([]);
  readonly hasCompany = signal(false);
  readonly busy = signal(false);
  /** Shown at once, before the server answers. */
  readonly sending = signal<string | null>(null);
  readonly failed = signal(false);
  readonly error = signal('');
  readonly inviting = signal(false);
  readonly settingsOpen = signal(false);
  readonly sidebar = signal(false);
  readonly files = signal<ChatAttachment[]>([]);
  readonly uploading = signal(false);
  readonly editingId = signal<string | null>(null);

  text = '';
  title = '';
  settings: ChatSettings = {};
  deletePassword = '';
  private timer?: ReturnType<typeof setInterval>;

  readonly suggestions = ['chat.s1', 'chat.s2', 'chat.s3', 'chat.s4'];

  /** The open dialogue is the diagnostics. */
  readonly diagnostic = computed(() => {
    const s = this.session();
    return s && this.active()?.id === s.conversationId ? s : null;
  });
  readonly asking = computed(() => this.diagnostic()?.status === 'IN_PROGRESS');
  readonly messages = computed<ChatMessage[]>(() => this.active()?.messages ?? []);
  readonly openSession = computed(() => {
    const s = this.session();
    return s && s.status !== 'PROVISIONED' ? s : null;
  });
  readonly name = computed(() => this.auth.user()?.firstName ?? '');

  constructor() {
    effect(() => {
      const lang = this.i18n.lang();
      const s = untracked(() => this.session());
      if (s && s.status !== 'PROVISIONED') this.api.act(s.id, 'language', { lang }).subscribe({ next: (x) => this.setSession(x), error: () => {} });
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  ngOnInit() {
    this.loadRows();
    this.api.diagnostic().subscribe({ next: (r) => this.setSession(r.session) });
    this.api.notices().subscribe({ next: (n) => this.notices.set(n) });
    this.api.settings().subscribe({ next: (s) => (this.settings = s) });
    this.company.home().subscribe({ next: (path) => this.hasCompany.set(path === '/commands') });
  }

  private loadRows() {
    this.api.conversations().subscribe({ next: (r) => this.rows.set(r) });
  }

  private setSession(s: Diagnostic | null) {
    this.session.set(s);
    clearInterval(this.timer);
    if (s?.status === 'ANALYZING') this.timer = setInterval(() => this.poll(s.id), 2000);
  }

  private poll(id: string) {
    this.api.diagnosticById(id).subscribe({
      next: (s) => {
        if (s.status === 'ANALYZING') {
          this.session.set(s);
          return;
        }
        this.setSession(s);
        this.api.notices().subscribe({ next: (n) => this.notices.set(n) });
        this.scroll();
      },
    });
  }

  // ─── Conversations ─────────────────────────────────────────────────────────

  open(id: string) {
    this.sidebar.set(false);
    this.inviting.set(false);
    this.error.set('');
    this.failed.set(false);
    this.files.set([]);
    this.api.conversation(id).subscribe({
      next: (c) => {
        this.active.set(c);
        // The answer could not be given earlier; offer to ask again.
        this.failed.set(c.kind === 'CHAT' && !!c.messages.at(-1)?.fromUser);
        this.scroll();
      },
    });
  }

  newChat() {
    this.active.set(null);
    this.sidebar.set(false);
    this.inviting.set(false);
    this.error.set('');
    this.failed.set(false);
    this.files.set([]);
  }

  startRename(row: ConversationRow, e: Event) {
    e.stopPropagation();
    this.title = row.title;
    this.editingId.set(row.id);
  }

  saveTitle(row: ConversationRow) {
    const title = this.title.trim();
    if (this.editingId() !== row.id) return;
    this.editingId.set(null);
    if (!title || title === row.title) return;
    this.api.rename(row.id, title).subscribe({ next: () => this.loadRows() });
  }

  removeRow(row: ConversationRow, e: Event) {
    e.stopPropagation();
    if (!confirm(this.i18n.t('chat.deleteConfirm', { title: row.title }))) return;
    this.api.remove(row.id).subscribe({
      next: () => {
        if (this.active()?.id === row.id) this.newChat();
        if (this.session()?.conversationId === row.id) this.setSession(null);
        this.loadRows();
      },
      error: (err) => this.fail(err),
    });
  }

  // ─── Messages ──────────────────────────────────────────────────────────────

  use(key: string) {
    this.text = this.i18n.t(key);
    this.submit();
  }

  onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      this.submit();
    }
  }

  submit() {
    const text = this.text.trim();
    if (!text || this.busy() || this.uploading()) return;
    const d = this.diagnostic();
    if (d?.status === 'ANALYZING') return;
    this.text = '';
    this.sending.set(text);
    this.scroll();
    if (d?.status === 'IN_PROGRESS' && d.question) {
      this.files.set([]);
      this.step(this.api.act(d.id, 'answer', { key: d.question.key, text }), text);
      return;
    }
    const attachmentIds = this.files().map((f) => f.id);
    this.files.set([]);
    this.exchange(this.api.send({ text, lang: this.i18n.lang(), conversationId: this.active()?.id, attachmentIds }), text);
  }

  retry() {
    const c = this.active();
    if (c) this.exchange(this.api.retry(c.id, this.i18n.lang()));
  }

  private exchange(call: Observable<Conversation>, restore = '') {
    this.busy.set(true);
    this.failed.set(false);
    this.error.set('');
    call.subscribe({
      next: (c) => {
        this.done();
        this.active.set(c);
        this.failed.set(!!c.failed);
        this.loadRows();
        this.scroll();
      },
      error: (err) => {
        this.done();
        this.text ||= restore;
        this.fail(err);
      },
    });
  }

  private done() {
    this.busy.set(false);
    this.sending.set(null);
  }

  private fail(err: { error?: { message?: string | string[] } }) {
    const code = err.error?.message;
    const key = `chat.err.${Array.isArray(code) ? '' : code}`;
    const text = this.i18n.t(key);
    this.error.set(text === key ? this.i18n.t('chat.err.generic') : text);
  }

  onFiles(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error.set('');
    this.uploading.set(true);
    this.api.upload(file, this.active()?.id).subscribe({
      next: (f) => {
        this.uploading.set(false);
        this.files.update((l) => [...l, f].slice(-5));
        const d = this.diagnostic();
        if (d) this.api.diagnosticById(d.id).subscribe({ next: (s) => this.session.set(s) });
      },
      error: (err) => {
        this.uploading.set(false);
        this.fail(err);
      },
    });
  }

  dropFile(id: string) {
    this.files.update((l) => l.filter((f) => f.id !== id));
  }

  /** Plain text: the bubble keeps line breaks, markdown marks are removed. */
  clean(text: string) {
    return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '');
  }

  private scroll() {
    setTimeout(() => {
      const el = this.scroller()?.nativeElement;
      el?.scrollTo({ top: el.scrollHeight });
    }, 30);
  }

  // ─── Management ────────────────────────────────────────────────────────────

  invite() {
    const s = this.openSession();
    this.sidebar.set(false);
    if (s) {
      this.open(s.conversationId);
      return;
    }
    this.inviting.set(true);
    this.scroll();
  }

  startDiagnostic() {
    const source = this.active()?.kind === 'CHAT' ? this.active()?.id : undefined;
    this.inviting.set(false);
    this.step(this.api.start(this.i18n.lang(), source));
  }

  skip() {
    const d = this.diagnostic();
    if (d?.question) this.step(this.api.act(d.id, 'skip', { key: d.question.key }));
  }

  back(key?: string) {
    const d = this.diagnostic();
    if (d) this.step(this.api.act(d.id, 'goto', key ? { key } : {}));
  }

  confirmSummary() {
    const d = this.diagnostic();
    if (d) this.step(this.api.act(d.id, 'confirm'));
  }

  retryAnalysis() {
    const d = this.diagnostic();
    if (d) this.step(this.api.act(d.id, 'retry'));
  }

  reopen() {
    const d = this.diagnostic();
    if (d) this.step(this.api.act(d.id, 'reopen'));
  }

  later() {
    this.newChat();
  }

  step(call: Observable<Diagnostic>, restore = '') {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    call.subscribe({
      next: (s) => {
        this.done();
        this.setSession(s);
        // "Back" brings the earlier answer for editing.
        this.text = s.status === 'IN_PROGRESS' ? (s.question?.previous ?? '') : '';
        this.open(s.conversationId);
        this.loadRows();
      },
      error: (err) => {
        this.done();
        this.text ||= restore;
        this.fail(err);
      },
    });
  }

  approved(companyId: string) {
    this.company.select(companyId);
    this.router.navigate(['/commands']);
  }

  // ─── Settings, notices, account ────────────────────────────────────────────

  saveSettings() {
    this.api.saveSettings(this.settings).subscribe({ next: () => this.settingsOpen.set(false), error: (e) => this.fail(e) });
  }

  openNotice(n: UserNotice) {
    this.notices.set([]);
    this.api.readNotices().subscribe();
    if (n.link === '/chat') {
      const s = this.session();
      if (s) this.open(s.conversationId);
    } else if (n.link) {
      this.router.navigate([n.link]);
    }
  }

  deleteAccount() {
    if (!this.deletePassword || !confirm(this.i18n.t('chat.deleteAccountConfirm'))) return;
    this.api.deleteAccount(this.deletePassword).subscribe({ next: () => this.logout(), error: () => this.error.set(this.i18n.t('chat.err.password')) });
  }

  logout() {
    this.company.clear();
    this.auth.logout();
  }
}
