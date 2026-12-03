import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import type { AppLang } from '../i18n/translations';

export interface ChatAttachment { id: string; name: string; size: number }
export interface ChatMessage { id: string; fromUser: boolean; content: string; createdAt: string; attachments: ChatAttachment[] }
export interface ConversationRow { id: string; title: string; kind: 'CHAT' | 'DIAGNOSTIC'; updatedAt: string }
export interface Conversation { id: string; title: string; kind: 'CHAT' | 'DIAGNOSTIC'; messages: ChatMessage[]; failed?: boolean }
export interface ChatSettings { style?: string; length?: string; instructions?: string }
export interface UserNotice { id: string; kind: string; link: string | null }

export interface Finding { text: string; kind: 'FACT' | 'ASSUMPTION'; confidence: 'LOW' | 'MEDIUM' | 'HIGH'; sources: string[]; obtainedAt: string }

export interface Proposal {
  profile: { name: string; industry: string; description: string; products: string; geography: string; directions: string; audience: string };
  departments: { id: string; name: string; description: string }[];
  positions: { id: string; title: string; departmentId: string | null; reportsToId: string | null; isHead: boolean; responsibilities: string }[];
  strategy: { title: string; direction: string; desiredResult: string; months: number };
  goals: { id: string; title: string; description: string; expectedResult: string; priority: string; months: number }[];
  plans: { id: string; goalId: string; title: string; stages: string[]; resources: string; responsibleId: string | null; months: number }[];
  projects: { id: string; planId: string; title: string; description: string; expectedResult: string; months: number }[];
  kpis: { id: string; scope: string; refId: string | null; goalId: string | null; name: string; unit: string; target: number | null }[];
  tasks: { id: string; projectId: string; title: string; responsibleId: string | null; days: number }[];
  recommendations: string[];
  missing: string[];
}

export interface Diagnostic {
  id: string;
  status: 'IN_PROGRESS' | 'REVIEW' | 'ANALYZING' | 'ANALYSIS_FAILED' | 'PROPOSED' | 'PROVISIONING' | 'PROVISIONED' | 'CANCELLED';
  conversationId: string;
  companyId: string | null;
  question: { key: string; block: string; text: string; previous: string | null } | null;
  canGoBack: boolean;
  blocks: { block: string; total: number; done: number }[];
  summary: { key: string; block: string; question: string; status: 'ANSWERED' | 'SKIPPED' | 'UNKNOWN' | 'NEEDS_CONFIRMATION' | null; text: string | null }[];
  documents: { id: string; name: string }[];
  stages: { key: string; status: 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED'; error: string | null; result: { findings: Finding[]; missing: string[] } | null; finishedAt: string | null }[];
  proposal: Proposal | null;
}

export interface PlanInfo {
  code: 'FREE' | 'START' | 'BUSINESS';
  price: number | null;
  companies: number | null;
  employees: number | null;
  branches: number | null;
  aiMessagesPerDay: number | null;
  integrations: string[];
  support: string;
  management: boolean;
}
export interface Plans { current: string; periodEnd: string | null; paymentsReady: boolean; currency: string; periodDays: number; plans: PlanInfo[] }

export interface Organization {
  managed: boolean;
  profile: { products: string | null; geography: string | null; audience: string | null; directions: string | null; branches: string | null; findings: Finding[]; missing: string[] } | null;
  departments: { id: string; name: string; description: string | null }[];
  positions: { id: string; title: string; departmentId: string | null; reportsToId: string | null; responsibilities: string | null; employee: { id: string; firstName: string; lastName: string } | null }[];
  kpis: { id: string; scope: string; departmentId: string | null; positionId: string | null; name: string; unit: string | null; target: number | null }[];
}

@Injectable({ providedIn: 'root' })
export class JourneyApi {
  private http = inject(HttpClient);
  private base = environment.apiUrl;

  conversations() { return this.http.get<ConversationRow[]>(`${this.base}/chat/conversations`); }
  conversation(id: string) { return this.http.get<Conversation>(`${this.base}/chat/conversations/${id}`); }
  rename(id: string, title: string) { return this.http.patch(`${this.base}/chat/conversations/${id}`, { title }); }
  remove(id: string) { return this.http.delete(`${this.base}/chat/conversations/${id}`); }
  send(body: { text: string; lang: AppLang; conversationId?: string; attachmentIds?: string[] }) { return this.http.post<Conversation>(`${this.base}/chat/messages`, body); }
  retry(id: string, lang: AppLang) { return this.http.post<Conversation>(`${this.base}/chat/conversations/${id}/retry`, { lang }); }
  upload(file: File, conversationId?: string) {
    const form = new FormData();
    if (conversationId) form.append('conversationId', conversationId);
    form.append('file', file);
    return this.http.post<ChatAttachment>(`${this.base}/chat/files`, form);
  }
  settings() { return this.http.get<ChatSettings>(`${this.base}/chat/settings`); }
  saveSettings(s: ChatSettings) { return this.http.put<ChatSettings>(`${this.base}/chat/settings`, s); }
  notices() { return this.http.get<UserNotice[]>(`${this.base}/chat/notifications`); }
  readNotices() { return this.http.post(`${this.base}/chat/notifications/read`, {}); }

  diagnostic() { return this.http.get<{ session: Diagnostic | null }>(`${this.base}/diagnostics/current`); }
  diagnosticById(id: string) { return this.http.get<Diagnostic>(`${this.base}/diagnostics/${id}`); }
  start(lang: AppLang, sourceConversationId?: string) { return this.http.post<Diagnostic>(`${this.base}/diagnostics`, { lang, sourceConversationId }); }
  act(id: string, action: 'answer' | 'skip' | 'goto' | 'language' | 'confirm' | 'retry' | 'reopen', body: object = {}) { return this.http.post<Diagnostic>(`${this.base}/diagnostics/${id}/${action}`, body); }
  cancel(id: string) { return this.http.post(`${this.base}/diagnostics/${id}/cancel`, {}); }
  saveProposal(id: string, proposal: Proposal) { return this.http.put<Diagnostic>(`${this.base}/diagnostics/${id}/proposal`, { proposal }); }
  approve(id: string) { return this.http.post<{ companyId: string }>(`${this.base}/diagnostics/${id}/approve`, {}); }

  plans() { return this.http.get<Plans>(`${this.base}/billing/plans`); }
  order(plan: string) { return this.http.post<{ orderId: string; checkoutUrl: string }>(`${this.base}/billing/orders`, { plan }); }
  orderStatus(id: string) { return this.http.get<{ status: 'PENDING' | 'PAID' | 'FAILED' }>(`${this.base}/billing/orders/${id}`); }

  organization(companyId: string) { return this.http.get<Organization>(`${this.base}/organization/companies/${companyId}`); }
  updatePosition(companyId: string, id: string, body: { title?: string; responsibilities?: string; employeeId?: string | null }) { return this.http.patch<Organization>(`${this.base}/organization/companies/${companyId}/positions/${id}`, body); }
  removePosition(companyId: string, id: string) { return this.http.delete<Organization>(`${this.base}/organization/companies/${companyId}/positions/${id}`); }

  deleteAccount(password: string) { return this.http.delete(`${this.base}/auth/me`, { body: { password } }); }
}
