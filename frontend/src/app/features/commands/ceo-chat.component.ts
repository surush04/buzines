import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, AssistantMessage, AssistantReply, HomeData, HomeProject, HomeRecommendation } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

/** The working chat with CEO AI on the home page; the same dialogue as in "AI Assistant". */
@Component({
  selector: 'app-ceo-chat',
  standalone: true,
  imports: [DatePipe, FormsModule, IconComponent, NgTemplateOutlet, TranslatePipe],
  templateUrl: './ceo-chat.component.html',
  styleUrl: './ceo-chat.component.scss',
  host: {
    '[class.expanded]': 'expanded()',
    '(document:keydown.escape)': 'menuOpen.set(false); expanded.set(false)',
  },
})
export class CeoChatComponent implements OnInit {
  private api = inject(ApiService);
  private companyContext = inject(CompanyContextService);
  private destroyed = false;
  readonly i18n = inject(TranslationService);

  readonly userName = input('');
  readonly ai = input<HomeData['ai'] | null>(null);
  /** The page could not be refreshed, so nothing is known about the AI service. */
  readonly offline = input(false);
  readonly projects = input<HomeProject[]>([]);
  readonly recommendations = input<HomeRecommendation[]>([]);

  readonly changed = output<void>();
  readonly togglePin = output<HomeProject>();
  readonly setVisibility = output<HomeProject>();
  readonly remind = output<void>();

  readonly quick = ['briefing', 'problems', 'progress'];
  readonly expanded = signal(false);
  readonly menuOpen = signal(false);
  readonly showOnPage = signal(false);
  readonly conversationId = signal<string | null>(null);
  readonly messages = signal<AssistantMessage[]>([]);
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly deciding = signal<string | null>(null);
  readonly error = signal('');

  readonly conversations = signal<{ id: string; title: string }[]>([]);
  readonly listening = signal(false);
  readonly voice = signal(false);
  readonly canListen = !!speechRecognition();
  readonly canSpeak = 'speechSynthesis' in window;
  private recognition: any = null;

  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  readonly busy = computed(() => this.sending() || this.deciding() !== null);
  readonly initial = computed(() => (this.userName().trim()[0] ?? '?').toUpperCase());
  readonly state = computed(() => (this.offline() ? 'error' : (this.ai()?.state ?? null)));

  /** The project created last in this dialogue, else a pinned one, else the one in most trouble. */
  readonly focus = computed<HomeProject | null>(() => {
    const projects = this.projects();
    const created = [...this.messages()]
      .reverse()
      .map((m) => m.action?.createdProjectId)
      .find((id) => id && projects.some((p) => p.id === id));
    const open = projects.filter((p) => ['new', 'planned', 'work', 'attention'].includes(p.status));
    return (
      projects.find((p) => p.id === created) ??
      open.find((p) => p.pinned) ??
      open.find((p) => p.status === 'attention') ??
      open[0] ??
      null
    );
  });

  readonly advice = computed(() => {
    const project = this.focus();
    return this.recommendations().find((r) => r.projectId === project?.id) ?? null;
  });

  private readonly focusId = computed(() => this.focus()?.id);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.recognition?.abort();
      if (this.canSpeak) speechSynthesis.cancel();
    });
    // Keep the newest message in view; a background refresh of the numbers must not scroll.
    effect(() => {
      this.messages();
      this.sending();
      this.focusId();
      setTimeout(() => {
        const el = this.body()?.nativeElement;
        el?.scrollTo({ top: el.scrollHeight });
      });
    });
  }

  ngOnInit() {
    this.companyContext.ensureCompany().subscribe({
      next: () => this.loadConversations(true),
    });
  }

  openConversation(id: string) {
    const companyId = this.companyContext.companyId();
    if (!companyId || this.busy()) return;
    this.menuOpen.set(false);
    this.error.set('');
    this.conversationId.set(id);
    this.messages.set([]);
    this.api.getAssistantMessages(companyId, id).subscribe({
      next: (list) => {
        // Another dialogue may have been opened, or a question sent, while this one was loading.
        if (this.conversationId() === id && !this.busy() && !this.messages().length) this.messages.set(list);
      },
      error: (err) => this.fail(err),
    });
  }

  removeConversation(id: string) {
    const companyId = this.companyContext.companyId();
    if (!companyId || this.busy() || !confirm(this.i18n.t('assistant.confirmDelete'))) return;
    this.api.deleteAssistantConversation(companyId, id).subscribe({
      next: () => {
        if (this.conversationId() === id) this.newConversation();
        this.loadConversations();
      },
      error: (err) => this.fail(err),
    });
  }

  toggleListening() {
    if (this.listening()) {
      this.recognition?.stop();
      return;
    }
    const Recognition = speechRecognition();
    if (!Recognition) return;
    this.error.set('');
    const recognition = new Recognition();
    this.recognition = recognition;
    recognition.lang = this.speechLang();
    recognition.interimResults = true;
    recognition.onresult = (e: any) => this.draft.set([...e.results].map((r: any) => r[0].transcript).join(''));
    recognition.onerror = (e: any) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') this.error.set(this.i18n.t('assistant.micError'));
    };
    recognition.onend = () => this.listening.set(false);
    try {
      recognition.start();
      this.listening.set(true);
    } catch {
      this.error.set(this.i18n.t('assistant.micError'));
    }
  }

  toggleVoice() {
    this.voice.update((on) => !on);
    if (!this.voice()) speechSynthesis.cancel();
  }

  private loadConversations(openLatest = false) {
    const companyId = this.companyContext.companyId();
    if (!companyId) return;
    this.api.getAssistantConversations(companyId).subscribe({
      next: (list) => {
        this.conversations.set(list);
        if (openLatest && list.length && !this.conversationId()) this.openConversation(list[0].id);
      },
    });
  }

  private speak(text: string) {
    if (!this.voice() || !this.canSpeak || this.destroyed) return;
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[•✓📎]/gu, ' '));
    utterance.lang = this.speechLang();
    speechSynthesis.speak(utterance);
  }

  /** Browsers have no Tajik speech support; Russian is the closest one. */
  private speechLang() {
    return this.i18n.lang() === 'en' ? 'en-US' : 'ru-RU';
  }

  project(message: AssistantMessage) {
    const id = message.action?.createdProjectId;
    return id ? (this.projects().find((p) => p.id === id) ?? null) : null;
  }

  newConversation() {
    if (this.busy()) return;
    this.menuOpen.set(false);
    this.conversationId.set(null);
    this.messages.set([]);
    this.error.set('');
  }

  onEnter(event: Event) {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    event.preventDefault();
    this.ask(this.draft());
  }

  ask(text: string) {
    const companyId = this.companyContext.companyId();
    const question = text.trim();
    if (!companyId || !question || this.busy()) return;
    this.menuOpen.set(false);
    this.sending.set(true);
    this.error.set('');
    this.draft.set('');
    const pending: AssistantMessage = { id: 'pending', fromUser: true, content: question, createdAt: new Date().toISOString() };
    this.messages.update((list) => [...list, pending]);
    this.api.askAssistant(companyId, question, this.conversationId() ?? undefined).subscribe({
      next: (res) => this.receive(res),
      error: (err) => {
        this.messages.update((list) => list.filter((m) => m.id !== 'pending'));
        this.draft.set(question);
        this.fail(err);
      },
    });
  }

  decide(message: AssistantMessage, approve: boolean) {
    const companyId = this.companyContext.companyId();
    if (!companyId || this.busy()) return;
    this.deciding.set(message.id);
    this.error.set('');
    this.api.decideAssistantAction(companyId, message.id, approve, this.showOnPage()).subscribe({
      next: (res) => {
        this.deciding.set(null);
        this.messages.update((list) => [
          ...list.map((m) =>
            m.id === message.id
              ? { ...m, actionStatus: res.status, action: { ...m.action!, createdProjectId: res.projectId } }
              : m,
          ),
          res.answer,
        ]);
        this.speak(res.answer.content);
        if (approve && !this.destroyed) this.changed.emit();
      },
      error: (err) => this.fail(err),
    });
  }

  async attach(event: Event) {
    const element = event.target as HTMLInputElement;
    const file = element.files?.[0];
    element.value = '';
    const companyId = this.companyContext.companyId();
    if (!file || !companyId || this.busy()) return;
    const text = /\.(txt|md|csv)$/i.test(file.name) && file.size <= 240_000 ? (await file.text()).trim() : '';
    if (!text || text.length > 60_000) {
      this.error.set(this.i18n.t('assistant.documentError'));
      return;
    }
    this.sending.set(true);
    this.error.set('');
    this.api.addAssistantDocument(companyId, file.name.slice(0, 160), text, this.conversationId() ?? undefined).subscribe({
      next: (res) => this.receive(res),
      error: (err) => this.fail(err),
    });
  }

  private receive(res: AssistantReply) {
    this.sending.set(false);
    const isNew = this.conversationId() !== res.conversationId;
    this.conversationId.set(res.conversationId);
    this.messages.update((list) => [...list.filter((m) => m.id !== 'pending'), res.question, res.answer]);
    this.speak(res.answer.content);
    if (isNew) this.loadConversations();
  }

  private fail(err: any) {
    this.sending.set(false);
    this.deciding.set(null);
    const msg = err.error?.message;
    this.error.set(Array.isArray(msg) ? msg.join(', ') : (msg ?? this.i18n.t('finance.error')));
  }
}

function speechRecognition(): any {
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
