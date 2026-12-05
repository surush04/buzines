import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { TranslationService } from '../../core/i18n/translation.service';

export type DepartmentKind = 'DEPARTMENT' | 'BRANCH' | 'BUSINESS_UNIT' | 'DIRECTION';
export type EmployeeStatus = 'ACTIVE' | 'INACTIVE' | 'ON_VACATION' | 'SICK_LEAVE' | 'TERMINATED';

export interface Dept {
  id: string;
  name: string;
  description: string | null;
  kind: DepartmentKind;
  parentId: string | null;
  managerId: string | null;
  functions: string | null;
  responsibility: string | null;
  archivedAt: string | null;
  employeeCount: number;
}

export interface Pos {
  id: string;
  title: string;
  departmentId: string | null;
  reportsToId: string | null;
  employeeId: string | null;
  responsibilities: string | null;
  authorities: string | null;
  requirements: string | null;
  responsibility: string | null;
  isHead: boolean;
  archivedAt: string | null;
  kpis: { id: string; name: string; unit: string | null; target: number | null }[];
}

export interface Emp {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  photoUrl: string | null;
  role: string;
  status: EmployeeStatus;
  departmentId: string | null;
  managerId: string | null;
  hiredAt: string | null;
  duties: string | null;
  authorities: string | null;
  active: boolean;
  positionId: string | null;
  reportsCount: number;
  kpis: { id: string; name: string; planValue: number | null; factValue: number | null; unit: string | null }[];
}

export interface Org {
  owner: { id: string; firstName: string; lastName: string; avatarUrl: string | null };
  departments: Dept[];
  positions: Pos[];
  employees: Emp[];
}

export interface Insight {
  code: string;
  params: Record<string, string | number>;
  target?: string;
}

export interface Overview {
  company: {
    id: string;
    name: string;
    description: string | null;
    industry: string | null;
    businessType: string | null;
    logoUrl: string | null;
    foundedAt: string | null;
    country: string | null;
    city: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    currency: string;
    timezone: string;
    businessProfile: { products: string | null; audience: string | null; problem: string | null; advantage: string | null; directions: string | null } | null;
  };
  counts: { employees: number; departments: number; directions: number };
  insights: Insight[];
}

export interface HistoryEvent {
  id: string;
  action: string;
  targetType: string;
  createdAt: string;
  actor: string | null;
  summary?: string;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  effectiveAt?: string | null;
}

export interface History {
  events: HistoryEvent[];
  snapshots: { id: string; summary: string; createdAt: string }[];
}

export interface Regulation {
  id: string;
  title: string;
  content: string;
  fileName: string | null;
  departmentId: string | null;
  positionId: string | null;
  responsibleId: string | null;
  effectiveAt: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  version: number;
  updatedAt: string;
  department?: { id: string; name: string } | null;
  position?: { id: string; title: string } | null;
  responsible?: { id: string; firstName: string; lastName: string } | null;
  versions?: { id: string; version: number; title: string; content: string; createdAt: string }[];
}

export interface Folder {
  name: string;
  builtIn: boolean;
  count: number;
}

export interface KDoc {
  id: string;
  folder: string;
  title: string;
  fileName: string;
  mimeType: string;
  size: number;
  departmentId: string | null;
  createdAt: string;
  snippet: string | null;
}

/** What the shared forms of the section can open. */
export type FormRequest =
  | { kind: 'profile' }
  | { kind: 'department'; item: Dept | null; parentId?: string | null }
  | { kind: 'position'; item: Pos | null; departmentId?: string | null }
  | { kind: 'employee' }
  | { kind: 'move'; mode: 'MOVE' | 'PROMOTE' | 'DEMOTE'; employee: Emp }
  | { kind: 'manager'; employee: Emp }
  | { kind: 'remove'; employee: Emp }
  | { kind: 'assign'; position: Pos }
  | { kind: 'regulation'; item: Regulation | null };

export type Tab = 'overview' | 'org' | 'departments' | 'roles' | 'regulations' | 'knowledge';
export const TABS: Tab[] = ['overview', 'org', 'departments', 'roles', 'regulations', 'knowledge'];

const EDITORS = ['COMPANY_OWNER', 'MANAGER', 'SUPER_ADMIN'];
const OWNERS = ['COMPANY_OWNER', 'SUPER_ADMIN'];
export const ACTIVE_STATUSES: EmployeeStatus[] = ['ACTIVE', 'ON_VACATION', 'SICK_LEAVE'];

export const fullName = (e: { firstName: string; lastName: string } | null | undefined) => (e ? `${e.firstName} ${e.lastName}`.trim() : '');
export const initials = (e: { firstName: string; lastName: string }) => `${e.firstName[0] ?? ''}${e.lastName[0] ?? ''}`.toUpperCase() || '?';

/** State and API of the "Company" section, shared by its tabs. */
@Injectable()
export class CompanyStore {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private i18n = inject(TranslationService);

  readonly companyId = signal<string | null>(null);
  readonly org = signal<Org | null>(null);
  readonly overview = signal<Overview | null>(null);
  readonly tab = signal<Tab>('overview');
  readonly form = signal<FormRequest | null>(null);
  /** Employee whose profile is open in the side panel */
  readonly profileId = signal<string | null>(null);
  /** Bumped after a regulation is saved, so the list reloads */
  readonly regulationsChanged = signal(0);
  readonly toast = signal('');
  readonly error = signal('');

  readonly canEdit = computed(() => EDITORS.includes(this.auth.user()?.role ?? ''));
  readonly isOwner = computed(() => OWNERS.includes(this.auth.user()?.role ?? ''));

  readonly departments = computed(() => (this.org()?.departments ?? []).filter((d) => !d.archivedAt));
  readonly positions = computed(() => (this.org()?.positions ?? []).filter((p) => !p.archivedAt));
  readonly people = computed(() => (this.org()?.employees ?? []).filter((e) => e.active));
  readonly profile = computed(() => this.org()?.employees.find((e) => e.id === this.profileId()) ?? null);

  private get base() {
    return `${environment.apiUrl}/structure/companies/${this.companyId()}`;
  }

  load() {
    this.http.get<Org>(`${this.base}/org`).subscribe({ next: (o) => this.org.set(o), error: (e) => this.fail(e) });
    this.http.get<Overview>(`${this.base}/overview`).subscribe({ next: (o) => this.overview.set(o), error: (e) => this.fail(e) });
  }

  /** Runs a change, then reloads the structure and the overview. */
  run<T>(req: Observable<T>, done?: (res: T) => void, okKey = 'co.saved') {
    this.error.set('');
    return req.pipe(
      tap({
        next: (res) => {
          this.load();
          this.notify(okKey);
          done?.(res);
        },
      }),
    );
  }

  t(key: string, params?: Record<string, string | number>) {
    return this.i18n.t(key, params);
  }

  notify(key: string) {
    this.toast.set(this.i18n.t(key));
    setTimeout(() => this.toast.set(''), 2600);
  }

  /** Text of a server error, translated when it has a known code. */
  message(err: unknown): string {
    if (!(err instanceof HttpErrorResponse)) return this.i18n.t('co.err.generic');
    if (err.status === 0) return this.i18n.t('co.err.offline');
    const body = err.error as { message?: unknown } | null;
    const msg = body?.message;
    const code = typeof msg === 'string' ? msg : Array.isArray(msg) ? String(msg[0]) : typeof msg === 'object' && msg ? String((msg as { message?: string }).message) : '';
    const key = `co.err.${code}`;
    const text = this.i18n.t(key);
    if (text !== key) return text;
    if (err.status === 403) return this.i18n.t('co.err.forbidden');
    return code || this.i18n.t('co.err.generic');
  }

  fail(err: unknown) {
    this.error.set(this.message(err));
  }

  open(f: FormRequest) {
    this.error.set('');
    this.form.set(f);
  }

  // ─── API ───────────────────────────────────────────────────────────────────

  saveProfile(body: object) { return this.http.put<Overview>(`${this.base}/profile`, body); }
  uploadLogo(file: File) { return this.http.post<{ logoUrl: string }>(`${this.base}/logo`, this.formData(file)); }
  uploadPhoto(id: string, file: File) { return this.http.post<{ photoUrl: string }>(`${this.base}/employees/${id}/photo`, this.formData(file)); }
  history() { return this.http.get<History>(`${this.base}/history`); }
  restore(id: string) { return this.http.post<{ ok: boolean; skipped: string[] }>(`${this.base}/versions/${id}/restore`, {}); }
  batch(body: object) { return this.http.post<{ ok: boolean; changed: number }>(`${this.base}/org/batch`, body); }

  addEmployee(body: object) { return this.http.post<{ id: string; linked: boolean; login: { email: string; password: string } | null }>(`${this.base}/employees`, body); }
  move(id: string, body: object) { return this.http.post(`${this.base}/employees/${id}/move`, body); }
  changeManager(id: string, body: object) { return this.http.post(`${this.base}/employees/${id}/manager`, body); }
  remove(id: string, body: object) { return this.http.post<{ ok: boolean; tasksMoved: number }>(`${this.base}/employees/${id}/remove`, body); }
  reactivate(id: string) { return this.http.post(`${this.base}/employees/${id}/reactivate`, {}); }

  department(id: string) { return this.http.get<DepartmentDetail>(`${this.base}/departments/${id}`); }
  createDepartment(body: object) { return this.http.post<Dept>(`${this.base}/departments`, body); }
  updateDepartment(id: string, body: object) { return this.http.patch<Dept>(`${this.base}/departments/${id}`, body); }
  archiveDepartment(id: string, reason?: string) { return this.http.post(`${this.base}/departments/${id}/archive`, { reason }); }
  restoreDepartment(id: string) { return this.http.post(`${this.base}/departments/${id}/restore`, {}); }

  createPosition(body: object) { return this.http.post<Pos>(`${this.base}/positions`, body); }
  updatePosition(id: string, body: object) { return this.http.patch<Pos>(`${this.base}/positions/${id}`, body); }
  assign(id: string, employeeId: string) { return this.http.post(`${this.base}/positions/${id}/assign/${employeeId}`, {}); }
  archivePosition(id: string, reason?: string) { return this.http.post(`${this.base}/positions/${id}/archive`, { reason }); }

  regulations() { return this.http.get<Regulation[]>(`${this.base}/regulations`); }
  regulation(id: string) { return this.http.get<Regulation>(`${this.base}/regulations/${id}`); }
  createRegulation(body: Record<string, string | null | undefined>, file?: File | null) { return this.http.post<Regulation>(`${this.base}/regulations`, this.multipart(body, file)); }
  updateRegulation(id: string, body: Record<string, string | null | undefined>, file?: File | null) { return this.http.patch<Regulation>(`${this.base}/regulations/${id}`, this.multipart(body, file)); }
  setRegulationStatus(id: string, archive: boolean) { return this.http.post(`${this.base}/regulations/${id}/${archive ? 'archive' : 'restore'}`, {}); }

  folders() { return this.http.get<Folder[]>(`${this.base}/knowledge/folders`); }
  createFolder(name: string) { return this.http.post<Folder[]>(`${this.base}/knowledge/folders`, { name }); }
  documents(folder: string, q: string) {
    const params: Record<string, string> = {};
    if (folder) params['folder'] = folder;
    if (q.trim()) params['q'] = q.trim();
    return this.http.get<KDoc[]>(`${this.base}/knowledge`, { params });
  }
  upload(file: File, folder: string, departmentId?: string | null) {
    return this.http.post<KDoc>(`${this.base}/knowledge`, this.multipart({ folder, departmentId }, file));
  }
  usage(id: string) { return this.http.get<{ regulations: number }>(`${this.base}/knowledge/${id}/usage`); }
  deleteDocument(id: string) { return this.http.delete(`${this.base}/knowledge/${id}`); }
  download(doc: KDoc) {
    this.http.get(`${this.base}/knowledge/${doc.id}/file`, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = doc.fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (e) => this.fail(e),
    });
  }

  // ─── Lookups ───────────────────────────────────────────────────────────────

  dept(id: string | null | undefined) { return this.org()?.departments.find((d) => d.id === id) ?? null; }
  pos(id: string | null | undefined) { return this.org()?.positions.find((p) => p.id === id) ?? null; }
  emp(id: string | null | undefined) { return this.org()?.employees.find((e) => e.id === id) ?? null; }
  title(e: Emp) { return this.pos(e.positionId)?.title ?? e.role; }

  /** Ids of everyone below an employee: they cannot become that employee's manager. */
  descendants(id: string, managers?: Map<string, string | null>): Set<string> {
    const map = managers ?? new Map((this.org()?.employees ?? []).map((e) => [e.id, e.managerId]));
    const out = new Set<string>();
    let grew = true;
    out.add(id);
    while (grew) {
      grew = false;
      for (const [child, parent] of map) {
        if (parent && out.has(parent) && !out.has(child)) {
          out.add(child);
          grew = true;
        }
      }
    }
    out.delete(id);
    return out;
  }

  private formData(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return fd;
  }

  private multipart(body: Record<string, string | null | undefined>, file?: File | null) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== null && v !== '') fd.append(k, v);
    if (file) fd.append('file', file);
    return fd;
  }
}

export interface DepartmentDetail {
  id: string;
  name: string;
  description: string | null;
  kind: DepartmentKind;
  functions: string | null;
  responsibility: string | null;
  archivedAt: string | null;
  manager: { id: string; firstName: string; lastName: string } | null;
  parent: { id: string; name: string } | null;
  children: { id: string; name: string }[];
  employees: { id: string; firstName: string; lastName: string; role: string; photoUrl: string | null }[];
  positions: { id: string; title: string; employeeId: string | null }[];
  kpis: { id: string; name: string; unit: string | null; target: number | null }[];
  regulations: { id: string; title: string }[];
  projects: { id: string; name: string; progress: number; deadline: string; status: string }[];
  tasks: { id: string; title: string; status: string; deadline: string | null }[];
  reports: { id: string; title: string; period: string; createdAt: string }[];
  blockers: Record<string, number>;
}
