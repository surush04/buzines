import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { TranslationService } from '../i18n/translation.service';
import { CompanyContextService } from './company-context.service';
import { HomeProject, Overview } from './api.service';

export type Metric = 'MANUAL' | 'REVENUE' | 'PROFIT' | 'EXPENSES';
export type KpiKey = 'profit' | 'revenue' | 'expenses';
export type Triple = Record<KpiKey, number | null>;

export interface StrategyItem {
  id: string;
  title: string;
  description: string | null;
  direction: string | null;
  desiredResult: string | null;
  reason: string | null;
  currentState: string | null;
  plannedResult: string | null;
  startDate: string;
  endDate: string;
  ownerId: string | null;
  owner: string | null;
  priority: string;
  status: string;
  isMain: boolean;
  progress: number | null;
  goalCount: number;
  planCount: number;
}

export interface KpiRow {
  id: string;
  name: string;
  employee: string;
  plan: number | null;
  fact: number | null;
  unit: string | null;
}

export interface GoalItem {
  id: string;
  title: string;
  description: string | null;
  expectedResult: string | null;
  metric: Metric;
  unit: string | null;
  startValue: number | null;
  targetValue: number | null;
  currentValue: number | null;
  deadline: string | null;
  ownerId: string | null;
  owner: string | null;
  priority: string;
  weight: number;
  status: string;
  planIds: string[];
  kpis: KpiRow[];
  measure: { start: number | null; target: number | null; current: number | null; progress: number | null; source: 'finance' | 'manual' | 'projects' | null };
}

export interface RoadmapProject {
  id: string;
  name: string;
  status: HomeProject['status'];
  closed: boolean;
  late: boolean;
  progress: number;
  startDate: string;
  deadline: string;
  priority: string;
  owner: string | null;
  dependsOnId: string | null;
  planOrder: number;
  tasks: { id: string; title: string; status: string; overdue: boolean; deadline: string | null; weight: number; assignee: string | null }[];
}

export interface PlanItem {
  id: string;
  title: string;
  description: string | null;
  startDate: string;
  endDate: string;
  ownerId: string | null;
  owner: string | null;
  priority: string;
  status: string;
  sortOrder: number;
  goalIds: string[];
  progress: number | null;
  late: boolean;
  projects: RoadmapProject[];
}

export interface FindingItem {
  key: string;
  level: 'ok' | 'warn' | 'bad';
  code: string;
  link: { kind: 'strategy' | 'goal' | 'plan' | 'project' | 'kpi' | 'finance' | 'team'; id: string | null };
  source: string;
  problem: string;
  responsible: string | null;
  due: string | null;
  advice: { reason: string; solution: string; result: string; resources: string } | null;
  canCreateTask: boolean;
}

export interface StrategyPage {
  generatedAt: string;
  today: string;
  timezone: string;
  year: number;
  years: number[];
  ai: { state: 'online' | 'limited' | 'error' | 'paused' };
  main: { id: string; title: string; progress: number | null } | null;
  strategies: StrategyItem[];
  archived: { id: string; title: string }[];
  selectedId: string | null;
  counts: { strategies: number; goals: number; plans: number; projects: number; tasks: number; overdue: number; kpi: number | null };
  goals: GoalItem[];
  plans: PlanItem[];
  freeProjects: { id: string; name: string }[];
  unlinkedGoals: { id: string; title: string }[];
  employees: { id: string; name: string; open: number }[];
  kpis: (KpiRow & { goalId: string | null })[];
  kpi: {
    period: Overview['period'];
    fact: Overview['finance'];
    warnings: string[];
    plan: Triple;
    months: { month: string; fact: Triple | null; plan: Triple | null; previous: Triple | null }[];
    currency: string | null;
  };
  findings: FindingItem[];
}

export interface Impact {
  code: string;
  name: string;
}

export interface TaskProposal {
  key: string;
  title: string;
  projectId: string;
  project: string;
  employeeId: string | null;
  deadline: string;
  problem: string;
  source: string;
}

export interface HistoryRow {
  id: string;
  action: string;
  at: string;
  by: string | null;
  changes: Record<string, [unknown, unknown]> | null;
}

export interface StrategyDraft {
  title: string;
  description: string | null;
  desiredResult: string | null;
  currentState: string | null;
  startDate: string;
  endDate: string;
  goals: { title: string; metric: Metric; unit: string | null; startValue: number | null; targetValue: number | null }[];
}

@Injectable({ providedIn: 'root' })
export class StrategyApiService {
  private http = inject(HttpClient);
  private company = inject(CompanyContextService);
  private i18n = inject(TranslationService);

  private url(path = '') {
    return `${environment.apiUrl}/strategy/companies/${this.company.companyId()}${path}`;
  }

  page(year: number | null, strategyId: string | null, period: Overview['period']) {
    let params = new HttpParams().set('period', period).set('lang', this.i18n.lang()).set('tz', Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (year) params = params.set('year', year);
    if (strategyId) params = params.set('strategyId', strategyId);
    return this.http.get<StrategyPage>(this.url(), { params });
  }

  create<T extends { id: string }>(kind: 'strategies' | 'goals' | 'plans', data: object) {
    return this.http.post<T>(this.url(`/${kind}`), data);
  }

  update(kind: 'strategies' | 'goals' | 'plans' | 'projects', id: string, data: object) {
    return this.http.patch<any>(this.url(`/${kind}/${id}`), data);
  }

  remove(kind: 'strategies' | 'goals' | 'plans', id: string, force = false) {
    return this.http.delete<any>(this.url(`/${kind}/${id}${force ? '?force=true' : ''}`));
  }

  duplicate(id: string) {
    return this.http.post<any>(this.url(`/strategies/${id}/duplicate`), {});
  }

  draft(text: string) {
    return this.http.post<StrategyDraft>(this.url(`/draft?lang=${this.i18n.lang()}`), { text });
  }

  history(kind: string, id: string) {
    return this.http.get<HistoryRow[]>(this.url(`/history/${kind}/${id}`));
  }

  proposeTasks(strategyId: string, keys?: string[]) {
    return this.http.post<TaskProposal[]>(this.url(`/strategies/${strategyId}/propose-tasks?lang=${this.i18n.lang()}`), { keys });
  }

  createTasks(tasks: { projectId: string; title: string; employeeId: string | null; deadline: string }[]) {
    return this.http.post<{ created: number }>(this.url('/tasks'), { tasks });
  }

  saveFinancePlan(months: { month: string; revenue: number; expenses: number; currency: string }[]) {
    return this.http.put<any>(this.url('/finance-plan'), { months });
  }
}
