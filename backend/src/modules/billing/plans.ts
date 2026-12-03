import { PlanCode } from '@prisma/client';

export interface PlanLimits {
  /** null is unlimited */
  companies: number | null;
  employees: number | null;
  branches: number | null;
  aiMessagesPerDay: number | null;
  integrations: string[];
  support: 'self' | 'email' | 'priority';
  /** Real actions: dispatching tasks, budgets, integrations, autonomous work */
  management: boolean;
}

const INTEGRATIONS = ['telegram', 'google_sheets', 'crm', 'accounting'];

export const PLANS: Record<PlanCode, PlanLimits> = {
  FREE: { companies: 1, employees: 5, branches: 1, aiMessagesPerDay: 50, integrations: [], support: 'self', management: false },
  START: { companies: 1, employees: 25, branches: 3, aiMessagesPerDay: 300, integrations: ['telegram'], support: 'email', management: true },
  BUSINESS: { companies: 5, employees: 250, branches: 30, aiMessagesPerDay: 2000, integrations: INTEGRATIONS, support: 'priority', management: true },
  LEGACY: { companies: null, employees: null, branches: null, aiMessagesPerDay: null, integrations: INTEGRATIONS, support: 'email', management: true },
};

export const PERIOD_DAYS = 30;

/** A paid plan past its period works as the free one. */
export function effectivePlan(sub: { plan: PlanCode; periodEnd: Date | null } | null | undefined, now = new Date()): PlanCode {
  if (!sub) return PlanCode.FREE;
  return sub.periodEnd && sub.periodEnd <= now ? PlanCode.FREE : sub.plan;
}

/** Renewing the same plan early adds to the paid time instead of cutting it. */
export function nextPeriodEnd(sub: { plan: PlanCode; periodEnd: Date | null } | null | undefined, plan: PlanCode, now = new Date()): Date {
  const from = sub?.plan === plan && sub.periodEnd && sub.periodEnd > now ? sub.periodEnd : now;
  return new Date(+from + PERIOD_DAYS * 24 * 3600_000);
}
