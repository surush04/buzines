import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, AssistantMessage, AssistantReply } from '../../core/services/api.service';
import { CompanyContextService } from '../../core/services/company-context.service';
import { TranslationService } from '../../core/i18n/translation.service';
import { FindingItem } from '../../core/services/strategy-api.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-strategy-ai',
  standalone: true,
  imports: [DatePipe, FormsModule, IconComponent, TranslatePipe],
  templateUrl: './strategy-ai.component.html',
  styleUrl: './strategy-ai.component.scss',
})
export class StrategyAiComponent {
  private api = inject(ApiService);
  private company = inject(CompanyContextService);
  readonly i18n = inject(TranslationService);

  readonly strategyId = input<string | null>(null);
  readonly findings = input<FindingItem[]>([]);

  readonly open = output<FindingItem>();
  readonly createTasks = output<string[] | undefined>();
  readonly changed = output<void>();
  readonly busyChange = output<boolean>();

  readonly messages = signal<AssistantMessage[]>([]);
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly deciding = signal<string | null>(null);
  readonly error = signal('');
  readonly showAll = signal(false);
  readonly recIndex = signal(0);
  private conversationId: string | null = null;
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  readonly busy = computed(() => this.sending() || this.deciding() !== null);
  readonly ordered = computed(() => {
    // Good news first, as in a report: what works, then what does not.
    const list = this.findings();
    const ok = list.filter((f) => f.level === 'ok');
    const rest = list.filter((f) => f.level !== 'ok');
    return this.showAll() ? [...ok, ...rest] : [...ok.slice(0, 2), ...rest.slice(0, Math.max(3, 5 - ok.length))];
  });
  readonly recommendations = computed(() => this.findings().filter((f) => f.advice));
  readonly rec = computed(() => this.recommendations()[Math.min(this.recIndex(), this.recommendations().length - 1)] ?? null);
  readonly canCreate = computed(() => this.findings().some((f) => f.canCreateTask));

  constructor() {
    effect(() => {
      const id = this.strategyId();
      untracked(() => this.load(id));
    });
    effect(() => this.busyChange.emit(this.busy()));
  }

  private scrollDown() {
    setTimeout(() => {
      const el = this.body()?.nativeElement;
      el?.scrollTo({ top: el.scrollHeight });
    });
  }

  step(by: number) {
    const n = this.recommendations().length;
    if (n) this.recIndex.update((i) => (Math.min(i, n - 1) + by + n) % n);
  }

  onEnter(event: Event) {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    event.preventDefault();
    this.ask(this.draft());
  }

  ask(text: string) {
    const companyId = this.company.companyId();
    const strategyId = this.strategyId();
    const question = text.trim();
    if (!companyId || !strategyId || !question || this.busy()) return;
    this.sending.set(true);
    this.error.set('');
    this.draft.set('');
    const pending: AssistantMessage = { id: 'pending', fromUser: true, content: question, createdAt: new Date().toISOString() };
    this.messages.update((list) => [...list, pending]);
    this.scrollDown();
    this.api.askAssistant(companyId, question, this.conversationId ?? undefined, strategyId).subscribe({
      next: (res) => this.receive(strategyId, res),
      error: (err) => {
        this.messages.update((list) => list.filter((m) => m.id !== 'pending'));
        this.draft.set(question);
        this.fail(err);
      },
    });
  }

  decide(m: AssistantMessage, approve: boolean) {
    const companyId = this.company.companyId();
    if (!companyId || this.busy()) return;
    this.deciding.set(m.id);
    this.api.decideAssistantAction(companyId, m.id, approve, true).subscribe({
      next: (res) => {
        this.deciding.set(null);
        this.messages.update((list) => [...list.map((x) => (x.id === m.id ? { ...x, actionStatus: res.status } : x)), res.answer]);
        this.scrollDown();
        if (approve) this.changed.emit();
      },
      error: (err) => this.fail(err),
    });
  }

  async attach(event: Event) {
    const element = event.target as HTMLInputElement;
    const file = element.files?.[0];
    element.value = '';
    const companyId = this.company.companyId();
    const strategyId = this.strategyId();
    if (!file || !companyId || !strategyId || this.busy()) return;
    const text = /\.(txt|md|csv)$/i.test(file.name) && file.size <= 240_000 ? (await file.text()).trim() : '';
    if (!text || text.length > 60_000) {
      this.error.set(this.i18n.t('assistant.documentError'));
      return;
    }
    this.sending.set(true);
    this.api.addAssistantDocument(companyId, file.name.slice(0, 160), text, this.conversationId ?? undefined, strategyId).subscribe({
      next: (res) => this.receive(strategyId, res),
      error: (err) => this.fail(err),
    });
  }

  private load(strategyId: string | null) {
    this.messages.set([]);
    this.conversationId = null;
    this.recIndex.set(0);
    this.error.set('');
    const companyId = this.company.companyId();
    if (!strategyId || !companyId) return;
    this.api.getAssistantConversations(companyId, strategyId).subscribe({
      next: ([latest]) => {
        if (!latest || this.strategyId() !== strategyId || this.busy()) return;
        this.conversationId = latest.id;
        this.api.getAssistantMessages(companyId, latest.id).subscribe({
          next: (list) => {
            if (this.strategyId() === strategyId && !this.busy()) this.messages.set(list.slice(-30));
          },
        });
      },
    });
  }

  private receive(strategyId: string, res: AssistantReply) {
    this.sending.set(false);
    // The owner may have switched to another strategy while the answer was on its way.
    if (this.strategyId() !== strategyId) return;
    this.conversationId = res.conversationId;
    this.messages.update((list) => [...list.filter((m) => m.id !== 'pending'), res.question, res.answer]);
    this.scrollDown();
  }

  private fail(err: any) {
    this.sending.set(false);
    this.deciding.set(null);
    const msg = err.error?.message;
    this.error.set(Array.isArray(msg) ? msg.join(', ') : (msg ?? this.i18n.t('finance.error')));
  }
}
