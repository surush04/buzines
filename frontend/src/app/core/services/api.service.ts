import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface FinancePeriod {
  /** YYYY-MM */
  month: string;
  revenue: number;
  expenses: number;
  currency: string;
  expenseItems?: { name: string; amount: number }[];
  cogs?: number | null;
  taxes?: number | null;
  /** Calculated by the finance module with the company's method. */
  profit?: number | null;
  margin?: number | null;
  updatedAt?: string;
}

export type MarginMethod = 'GROSS' | 'OPERATING' | 'NET';

export interface CompanyAlert {
  kind: 'critical' | 'overdue' | 'kpi' | 'recommendation';
  code: string;
  severity: 'high' | 'medium' | 'low';
  params: Record<string, string | number>;
  link: string;
}

interface TeamGroup {
  people: number;
  total: number;
  done: number;
  overdue: number;
  kpi: number | null;
  score: number | null;
}

export interface Overview {
  period: 'month' | 'quarter' | 'year';
  finance: {
    currency: string;
    method: MarginMethod;
    from: string;
    to: string;
    revenue: number;
    expenses: number;
    profit: number | null;
    margin: number | null;
    change: { revenue: number | null; expenses: number | null; profit: number | null; margin: number | null } | null;
    categories: { name: string; amount: number }[];
    series: { month: string; revenue: number; expenses: number; profit: number | null }[];
  } | null;
  projects: {
    active: number;
    fresh: number;
    problem: number;
    cards: {
      id: string;
      name: string;
      status: string;
      progress: number;
      deadline: string;
      overdue: number;
      blocked: number;
      active: boolean;
      isNew: boolean;
      problem: boolean;
    }[];
  };
  team: TeamGroup & {
    departments: (TeamGroup & { name: string | null })[];
    members: (TeamGroup & { id: string; name: string })[];
  };
  issues: { id: string; title: string; evidence: string }[];
  recommendations: { id: string; title: string; description: string }[];
  alerts: CompanyAlert[];
}

export interface HomeProject {
  id: string;
  name: string;
  description: string | null;
  goal: string | null;
  kpi: string | null;
  status: 'new' | 'planned' | 'work' | 'paused' | 'attention' | 'done' | 'archived' | 'cancelled';
  storedStatus: string;
  progress: number;
  priority: string;
  deadline: string;
  budget: number | null;
  owner: string | null;
  pinned: boolean;
  showOnPage: boolean;
  sourceMessageId: string | null;
  stats: {
    total: number;
    done: number;
    inProgress: number;
    overdue: number;
    blocked: number;
    verified: number;
    reports: number;
  };
  tasks: { id: string; title: string; status: string; weight: number; deadline: string | null; assignee: string | null }[];
}

export interface HomeRecommendation {
  code: string;
  severity: 'high' | 'medium';
  projectId: string | null;
  params: Record<string, string | number>;
  responsible: string | null;
  due: string;
  expectedProgress: number | null;
  link: string;
}

export interface HomeData {
  generatedAt: string;
  timezone: string;
  greeting: {
    hour: number;
    active: number;
    attention: number;
    revenueChange: number | null;
    expensesChange: number | null;
    hasFinance: boolean;
  };
  ai: { state: 'online' | 'limited' | 'error' | 'paused'; provider: string };
  finance: (NonNullable<Overview['finance']> & { updatedAt: string; warnings: string[] }) | null;
  projects: HomeProject[];
  recommendations: HomeRecommendation[];
  alerts: CompanyAlert[];
}

export interface AssistantAction {
  kind: string;
  steps?: { title: string; employeeName?: string }[];
  createdProjectId?: string;
}

export interface AssistantMessage {
  id: string;
  fromUser: boolean;
  content: string;
  action?: AssistantAction | null;
  actionStatus?: 'PENDING' | 'DONE' | 'CANCELLED' | 'FAILED' | null;
  createdAt: string;
}

export interface AssistantReply {
  conversationId: string;
  question: AssistantMessage;
  answer: AssistantMessage;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  // Companies
  getCompanies() {
    return this.http.get<any[]>(`${this.base}/companies`);
  }

  getCompany(id: string) {
    return this.http.get<any>(`${this.base}/companies/${id}`);
  }

  createCompany(data: { name: string; description?: string; industry?: string }) {
    return this.http.post<any>(`${this.base}/companies`, data);
  }

  completeOnboarding(companyId: string, data: any) {
    return this.http.post<any>(`${this.base}/companies/${companyId}/onboarding`, data);
  }

  updateCompanySettings(companyId: string, data: any) {
    return this.http.put<any>(`${this.base}/companies/${companyId}/settings`, data);
  }

  updateAiSettings(companyId: string, data: any) {
    return this.http.put<any>(`${this.base}/companies/${companyId}/ai-settings`, data);
  }

  updateBusinessProfile(companyId: string, data: any) {
    return this.http.put<any>(`${this.base}/companies/${companyId}/business-profile`, data);
  }

  resetCompanyData(companyId: string) {
    return this.http.post<any>(`${this.base}/companies/${companyId}/reset-data`, {});
  }

  // Employees
  getEmployees(companyId: string) {
    return this.http.get<any[]>(`${this.base}/companies/${companyId}/employees`);
  }

  createEmployee(companyId: string, data: any) {
    return this.http.post<any>(`${this.base}/companies/${companyId}/employees`, data);
  }

  // AI assistant
  getAssistantConversations(companyId: string, strategyId?: string) {
    return this.http.get<{ id: string; title: string; updatedAt: string }[]>(
      `${this.base}/assistant/companies/${companyId}/conversations${strategyId ? `?strategyId=${strategyId}` : ''}`,
    );
  }

  getAssistantMessages(companyId: string, id: string) {
    return this.http.get<AssistantMessage[]>(`${this.base}/assistant/companies/${companyId}/conversations/${id}`);
  }

  deleteAssistantConversation(companyId: string, id: string) {
    return this.http.delete<any>(`${this.base}/assistant/companies/${companyId}/conversations/${id}`);
  }

  askAssistant(companyId: string, text: string, conversationId?: string, strategyId?: string) {
    return this.http.post<AssistantReply>(`${this.base}/assistant/companies/${companyId}/messages`, {
      text,
      conversationId,
      strategyId,
    });
  }

  decideAssistantAction(companyId: string, messageId: string, approve: boolean, showOnPage?: boolean) {
    return this.http.post<{ status: 'DONE' | 'CANCELLED' | 'FAILED'; projectId?: string; answer: AssistantMessage }>(
      `${this.base}/assistant/companies/${companyId}/messages/${messageId}/decide`,
      { approve, showOnPage },
    );
  }

  addAssistantDocument(companyId: string, name: string, text: string, conversationId?: string, strategyId?: string) {
    return this.http.post<AssistantReply>(`${this.base}/assistant/companies/${companyId}/documents`, {
      name,
      text,
      conversationId,
      strategyId,
    });
  }

  getHome(companyId: string, period: Overview['period']) {
    const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
    return this.http.get<HomeData>(`${this.base}/dashboard/companies/${companyId}/home?period=${period}&tz=${tz}`);
  }

  updateProject(companyId: string, projectId: string, data: { status?: string; showOnPage?: boolean }) {
    return this.http.patch<any>(`${this.base}/companies/${companyId}/projects/${projectId}`, data);
  }

  setProjectPin(companyId: string, projectId: string, pinned: boolean) {
    const url = `${this.base}/companies/${companyId}/projects/${projectId}/pin`;
    return pinned ? this.http.put<any>(url, {}) : this.http.delete<any>(url);
  }

  getOverview(companyId: string, period: Overview['period']) {
    return this.http.get<Overview>(`${this.base}/dashboard/companies/${companyId}/overview?period=${period}`);
  }

  // Finance
  getFinance(companyId: string) {
    return this.http.get<FinancePeriod[]>(`${this.base}/companies/${companyId}/finance`);
  }

  saveFinance(companyId: string, data: FinancePeriod) {
    return this.http.put<FinancePeriod>(`${this.base}/companies/${companyId}/finance`, data);
  }

  deleteFinance(companyId: string, month: string) {
    return this.http.delete<any>(`${this.base}/companies/${companyId}/finance/${month}`);
  }

  // Projects
  getProjects(companyId: string) {
    return this.http.get<any[]>(`${this.base}/companies/${companyId}/projects`);
  }

  createProject(companyId: string, data: any) {
    return this.http.post<any>(`${this.base}/companies/${companyId}/projects`, data);
  }

  // Dashboard
  getDashboard(companyId: string) {
    return this.http.get<any>(`${this.base}/dashboard/companies/${companyId}`);
  }

  getManagerDashboard(companyId: string) {
    return this.http.get<any>(`${this.base}/dashboard/companies/${companyId}/manager`);
  }

  // AI
  breakdownProject(projectId: string) {
    return this.http.post(`${this.base}/ai/projects/${projectId}/breakdown`, {});
  }

  generateDailyPlans(companyId: string) {
    return this.http.post(`${this.base}/ai/companies/${companyId}/daily-plans`, {});
  }

  getRecommendations(companyId: string) {
    return this.http.get<any[]>(`${this.base}/ai/companies/${companyId}/recommendations`);
  }

  getAiActivity(companyId: string) {
    return this.http.get<{ icon: string; message: string; time: string }[]>(
      `${this.base}/ai/companies/${companyId}/activity`,
    );
  }

  // Admin Directives — owner gives order, AI executes
  createDirective(companyId: string, instruction: string, autoDispatch = true, showOnPage = true) {
    return this.http.post<any>(`${this.base}/directives/companies/${companyId}`, {
      instruction,
      autoDispatch,
      showOnPage,
    });
  }

  setDirectiveVisibility(directiveId: string, companyId: string, showOnPage: boolean) {
    return this.http.patch<any>(
      `${this.base}/directives/${directiveId}/companies/${companyId}/visibility`,
      { showOnPage },
    );
  }

  dispatchTasks(companyId: string, directiveId?: string) {
    return this.http.post<any>(`${this.base}/directives/companies/${companyId}/dispatch`, {
      directiveId,
    });
  }

  getDirectives(companyId: string) {
    return this.http.get<any[]>(`${this.base}/directives/companies/${companyId}`);
  }

  deleteTask(taskId: string, companyId: string) {
    return this.http.delete<any>(`${this.base}/directives/tasks/${taskId}/companies/${companyId}`);
  }

  deleteDirective(directiveId: string, companyId: string) {
    return this.http.delete<any>(`${this.base}/directives/${directiveId}/companies/${companyId}`);
  }

  followUpDirectives(companyId: string) {
    return this.http.post(`${this.base}/directives/companies/${companyId}/follow-up`, {});
  }

  runProactiveAi(companyId: string) {
    return this.http.post<any>(`${this.base}/directives/companies/${companyId}/proactive`, {});
  }

  autoAnalyze(companyId: string) {
    return this.http.post<any>(`${this.base}/directives/companies/${companyId}/auto-analyze`, {});
  }

  getAiStatus(companyId: string) {
    return this.http.get<{ snapshot: string }>(`${this.base}/ai/companies/${companyId}/status`);
  }

  getBusinessAnalysis(companyId: string) {
    return this.http.post<any>(`${this.base}/ai/companies/${companyId}/business-analysis`, {});
  }

  getCeoBoard(companyId: string) {
    return this.http.get<any>(`${this.base}/ceo/companies/${companyId}`);
  }

  diagnoseCeo(companyId: string) {
    return this.http.post<any>(`${this.base}/ceo/companies/${companyId}/diagnose`, {});
  }

  createCeoGoal(companyId: string, data: { title: string; description?: string; targetValue?: number; unit?: string }) {
    return this.http.post<any>(`${this.base}/ceo/companies/${companyId}/goals`, data);
  }

  createCeoKpi(companyId: string, data: { employeeId: string; name: string; planValue?: number; factValue?: number; unit?: string }) {
    return this.http.post<any>(`${this.base}/ceo/companies/${companyId}/kpis`, data);
  }

  decideCeo(companyId: string, decisionId: string, approve: boolean) {
    return this.http.post<any>(`${this.base}/ceo/companies/${companyId}/decisions/${decisionId}`, { approve });
  }

  verifyCeo(companyId: string, decisionId: string, actualEffect: string) {
    return this.http.post<any>(`${this.base}/ceo/companies/${companyId}/decisions/${decisionId}/verify`, {
      actualEffect,
    });
  }

  getMyWork() {
    return this.http.get<any>(`${this.base}/work/me`);
  }

  getMyTasks() {
    return this.http.get<{ open: any[]; done: any[] }>(`${this.base}/work/tasks`);
  }

  respondMyTask(
    taskId: string,
    message: string,
    extras?: { evidenceLinks?: string[]; measurableOutcome?: string; claimedValue?: number },
  ) {
    return this.http.post<any>(`${this.base}/work/tasks/${taskId}/respond`, { message, ...extras });
  }

  getControlCenter(companyId: string) {
    return this.http.get<any>(`${this.base}/ops/companies/${companyId}/control-center`);
  }

  pauseAi(companyId: string, paused: boolean, reason?: string) {
    return this.http.post<any>(`${this.base}/ops/companies/${companyId}/pause`, { paused, reason });
  }

  getVerificationReports(companyId: string, status?: string) {
    const q = status ? `?status=${status}` : '';
    return this.http.get<any[]>(`${this.base}/verification/companies/${companyId}/reports${q}`);
  }

  reviewCompletion(companyId: string, reportId: string, approve: boolean, reason?: string) {
    return this.http.post<any>(`${this.base}/verification/companies/${companyId}/reports/${reportId}/review`, {
      approve,
      reason,
    });
  }

  getWorkflows(companyId: string) {
    return this.http.get<any[]>(`${this.base}/workflows/companies/${companyId}`);
  }

  createWorkflow(companyId: string, data: any) {
    return this.http.post<any>(`${this.base}/workflows/companies/${companyId}`, data);
  }

  updateWorkflow(companyId: string, id: string, data: any) {
    return this.http.put<any>(`${this.base}/workflows/companies/${companyId}/${id}`, data);
  }

  deleteWorkflow(companyId: string, id: string) {
    return this.http.delete<any>(`${this.base}/workflows/companies/${companyId}/${id}`);
  }

  getMemories(companyId: string, q?: string) {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return this.http.get<any[]>(`${this.base}/memory/companies/${companyId}${qs}`);
  }

  createMemory(companyId: string, data: any) {
    return this.http.post<any>(`${this.base}/memory/companies/${companyId}`, data);
  }

  deleteMemory(companyId: string, id: string) {
    return this.http.delete<any>(`${this.base}/memory/companies/${companyId}/${id}`);
  }

  getWorkload(companyId: string) {
    return this.http.get<any>(`${this.base}/resources/companies/${companyId}`);
  }

  saveCapacity(companyId: string, employeeId: string, data: any) {
    return this.http.put<any>(`${this.base}/resources/companies/${companyId}/employees/${employeeId}/capacity`, data);
  }

  getScenarios(companyId: string) {
    return this.http.get<any[]>(`${this.base}/simulator/companies/${companyId}`);
  }

  runScenario(companyId: string, data: any) {
    return this.http.post<any>(`${this.base}/simulator/companies/${companyId}`, data);
  }

  getIntegrations(companyId: string) {
    return this.http.get<any[]>(`${this.base}/integrations/companies/${companyId}`);
  }

  connectIntegration(companyId: string, type: string) {
    return this.http.post<any>(`${this.base}/integrations/companies/${companyId}/${type}/connect`, {});
  }

  disconnectIntegration(companyId: string, type: string) {
    return this.http.post<any>(`${this.base}/integrations/companies/${companyId}/${type}/disconnect`, {});
  }

  getDecisionJournal(companyId: string) {
    return this.http.get<any[]>(`${this.base}/ceo/companies/${companyId}/decisions`);
  }
}
