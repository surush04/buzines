import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { CompanyStore, Folder, KDoc } from './company-store';

const ACCEPT = '.pdf,.docx,.xlsx,.pptx,.txt,.csv,.md';

/** "Knowledge base": company documents the CEO AI reads and cites. */
@Component({
  selector: 'app-co-knowledge',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslatePipe, IconComponent],
  styles: `
    .kb { display: grid; gap: 14px; grid-template-columns: 230px 1fr; }
    @media (max-width: 760px) { .kb { grid-template-columns: 1fr; } }
    .folders button { display: flex; justify-content: space-between; width: 100%; padding: 8px 10px; border-radius: 9px; text-align: left; }
    .folders button.on { background: var(--soft); font-weight: 700; }
    .drop { padding: 18px; border: 2px dashed var(--line); border-radius: 14px; text-align: center; }
    .drop.over { border-color: var(--gold); background: rgba(201, 154, 65, 0.08); }
  `,
  template: `
    <div class="kb">
      <aside class="card folders">
        <div class="card-head"><h2>{{ 'co.folders' | t }}</h2></div>
        @for (f of folders(); track f.name) {
          <button type="button" [class.on]="folder() === f.name && !query()" (click)="pickFolder(f.name)">
            <span><app-icon name="folder" /> {{ label(f.name) }}</span><span class="muted small">{{ f.count }}</span>
          </button>
        }
        @if (store.canEdit()) {
          <div class="row" style="margin-top: 10px">
            <input class="search grow" maxlength="80" [placeholder]="'co.newFolder' | t" [(ngModel)]="newFolder" (keydown.enter)="createFolder()" />
            <button type="button" class="btn icon" [attr.aria-label]="'co.createFolder' | t" [disabled]="!newFolder.trim()" (click)="createFolder()"><app-icon name="plus" /></button>
          </div>
        }
      </aside>

      <div class="stack">
        <div class="toolbar" style="margin: 0">
          <input class="search grow" type="search" [placeholder]="'co.searchDocs' | t" [ngModel]="query()" (ngModelChange)="search($event)" />
        </div>

        @if (store.canEdit()) {
          <label class="drop" [class.over]="over()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="dropFile($event)">
            <input type="file" hidden [accept]="accept" multiple (change)="pick($event)" />
            <app-icon name="clip" />
            <b> {{ (uploading() ? 'co.uploading' : 'co.uploadDoc') | t }}</b>
            <p class="small muted">{{ 'co.uploadHint' | t: { folder: folderLabel() } }}</p>
          </label>
        }

        <section class="card">
          <div class="card-head"><h2>{{ query() ? ('co.searchResults' | t) : folderLabel() }}</h2></div>
          <ul class="list">
            @for (d of docs(); track d.id) {
              <li>
                <app-icon name="report" />
                <span class="grow">
                  <b>{{ d.title }}</b> <span class="chip">{{ ext(d.fileName) }}</span><br />
                  <span class="small muted">{{ size(d.size) }} · {{ d.createdAt | date: 'dd.MM.yyyy' }}@if (query()) { · {{ label(d.folder) }} }</span>
                  @if (d.snippet) { <br /><span class="small">{{ d.snippet }}</span> }
                </span>
                <button type="button" class="btn icon" [attr.aria-label]="'co.download' | t" [title]="'co.download' | t" (click)="store.download(d)"><app-icon name="arrow" /></button>
                @if (store.canEdit()) { <button type="button" class="btn icon danger" [attr.aria-label]="'co.deleteDoc' | t" [title]="'co.deleteDoc' | t" (click)="remove(d)"><app-icon name="trash" /></button> }
              </li>
            } @empty {
              <li class="empty">{{ (query() ? 'co.noResults' : 'co.noDocs') | t }}</li>
            }
          </ul>
          <p class="small muted" style="margin-top: 8px">{{ 'co.kbHint' | t }}</p>
        </section>
      </div>
    </div>
  `,
})
export class KnowledgeTabComponent implements OnInit {
  readonly store = inject(CompanyStore);
  readonly folders = signal<Folder[]>([]);
  readonly docs = signal<KDoc[]>([]);
  readonly folder = signal('company');
  readonly query = signal('');
  readonly over = signal(false);
  readonly uploading = signal(false);
  readonly accept = ACCEPT;
  newFolder = '';
  private timer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit() {
    this.loadFolders();
    this.loadDocs();
  }

  folderLabel() {
    return this.label(this.folder());
  }

  /** Built-in folders are translated; folders made by people keep their name. */
  label(name: string) {
    const key = 'co.folder.' + name;
    const text = this.store.t(key);
    return text === key ? name : text;
  }

  ext(name: string) {
    return (name.split('.').pop() ?? '').toUpperCase();
  }

  size(bytes: number) {
    return bytes > 1_000_000 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  loadFolders() {
    this.store.folders().subscribe({ next: (f) => this.folders.set(f), error: (e) => this.store.fail(e) });
  }

  loadDocs() {
    this.store.documents(this.folder(), this.query()).subscribe({ next: (d) => this.docs.set(d), error: (e) => this.store.fail(e) });
  }

  pickFolder(name: string) {
    this.query.set('');
    this.folder.set(name);
    this.loadDocs();
  }

  search(q: string) {
    this.query.set(q);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.loadDocs(), 300);
  }

  createFolder() {
    const name = this.newFolder.trim();
    if (!name) return;
    this.store.createFolder(name).subscribe({
      next: (f) => {
        this.folders.set(f);
        this.newFolder = '';
        this.pickFolder(name);
      },
      error: (e) => this.store.fail(e),
    });
  }

  pick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    this.upload([...(input.files ?? [])]);
    input.value = '';
  }

  dropFile(ev: DragEvent) {
    ev.preventDefault();
    this.over.set(false);
    this.upload([...(ev.dataTransfer?.files ?? [])]);
  }

  /** Uploads one file after another; the text of each is extracted on the server. */
  private upload(files: File[]) {
    if (!files.length || this.uploading()) return;
    this.uploading.set(true);
    const next = () => {
      const file = files.shift();
      if (!file) {
        this.uploading.set(false);
        this.loadFolders();
        this.loadDocs();
        this.store.notify('co.uploaded');
        return;
      }
      this.store.upload(file, this.folder()).subscribe({
        next: () => next(),
        error: (e) => {
          this.store.error.set(`${file.name}: ${this.store.message(e)}`);
          next();
        },
      });
    };
    this.store.error.set('');
    next();
  }

  remove(d: KDoc) {
    this.store.usage(d.id).subscribe({
      next: (u) => {
        const warn = u.regulations ? `${this.store.t('co.docInUse', { n: u.regulations })}\n\n` : '';
        if (!confirm(warn + this.store.t('co.deleteDocConfirm', { name: d.title }))) return;
        this.store.deleteDocument(d.id).subscribe({
          next: () => {
            this.loadDocs();
            this.loadFolders();
            this.store.notify('co.deleted');
          },
          error: (e) => this.store.fail(e),
        });
      },
      error: (e) => this.store.fail(e),
    });
  }
}
