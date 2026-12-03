import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, of, switchMap, throwError } from 'rxjs';
import { ApiService } from './api.service';

const KEY = 'company_id';

@Injectable({ providedIn: 'root' })
export class CompanyContextService {
  private api = inject(ApiService);

  readonly companyId = signal<string | null>(null);
  readonly companyName = signal<string | null>(null);
  readonly onboardingDone = signal<boolean | null>(null);
  readonly companies = signal<{ id: string; name: string }[]>([]);

  /** The panel when there is a ready company, the AI Assistant otherwise. */
  home(): Observable<'/commands' | '/chat'> {
    return this.api.getCompanies().pipe(
      map((companies) => {
        const company = this.pick(companies);
        if (!company) return '/chat' as const;
        this.companies.set(companies.filter((c) => c.onboardingDone).map((c) => ({ id: c.id, name: c.name })));
        this.use(company);
        return '/commands' as const;
      }),
    );
  }

  /** Remembers the chosen company of an owner who has several. */
  select(id: string) {
    this.clear();
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // The first company is used instead.
    }
  }

  private pick(companies: any[]) {
    const ready = companies.filter((c) => c.onboardingDone);
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      saved = null;
    }
    return ready.find((c) => c.id === saved) ?? ready[0] ?? null;
  }

  private use(company: any) {
    this.companyId.set(company.id);
    this.companyName.set(company.name);
    this.onboardingDone.set(true);
  }

  /** Returns the current company; a company is created only through the diagnostics. */
  ensureCompany(): Observable<string> {
    const existing = this.companyId();
    if (existing) {
      return new Observable((observer) => {
        observer.next(existing);
        observer.complete();
      });
    }

    return this.home().pipe(
      switchMap(() => {
        const id = this.companyId();
        return id ? of(id) : throwError(() => new Error('NO_COMPANY'));
      }),
    );
  }

  clear() {
    this.companyId.set(null);
    this.companyName.set(null);
    this.onboardingDone.set(null);
  }
}
