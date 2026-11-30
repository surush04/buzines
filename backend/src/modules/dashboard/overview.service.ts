import { Injectable } from '@nestjs/common';
import { VerificationStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Period, buildAlerts, financeOverview, projectOverview, teamOverview } from './overview';

@Injectable()
export class OverviewService {
  constructor(private prisma: PrismaService) {}

  async overview(companyId: string, period: Period = 'month') {
    const [settings, finance, projects, employees, recommendations, pendingReports, pendingDecisions, issues] = await Promise.all([
      this.prisma.companySettings.findUnique({ where: { companyId }, select: { marginMethod: true } }),
      this.prisma.financePeriod.findMany({ where: { companyId } }),
      this.prisma.project.findMany({
        where: { companyId },
        include: { tasks: { where: { parentTaskId: null }, select: { status: true, deadline: true, weight: true, completedAt: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.employee.findMany({
        where: { companyId, status: 'ACTIVE' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          department: { select: { name: true } },
          taskAssignments: { select: { task: { select: { status: true, deadline: true, completedAt: true } } } },
          kpis: { select: { name: true, planValue: true, factValue: true } },
        },
      }),
      this.prisma.aiRecommendation.findMany({
        where: { companyId, isDismissed: false },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      this.prisma.completionReport.count({ where: { companyId, status: VerificationStatus.PENDING_REVIEW } }),
      this.prisma.ceoDecision.count({ where: { companyId, status: { in: ['PROPOSED', 'PENDING_APPROVAL'] } } }),
      this.prisma.ceoIssue.findMany({
        where: { companyId, status: { in: ['OPEN', 'IN_REVIEW'] } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, title: true, evidence: true, urgency: true },
      }),
    ]);

    const members = employees.map((e) => ({
      id: e.id,
      name: `${e.firstName} ${e.lastName}`,
      department: e.department?.name ?? null,
      tasks: e.taskAssignments.map((a) => a.task),
      kpis: e.kpis,
    }));
    const financeData = financeOverview(finance, period, settings?.marginMethod);
    const projectData = projectOverview(projects);
    const teamData = teamOverview(members);

    return {
      period,
      finance: financeData,
      projects: projectData,
      team: teamData,
      issues,
      recommendations,
      alerts: buildAlerts({
        finance: financeData,
        projects: projectData,
        team: teamData,
        kpis: employees.flatMap((e) => e.kpis.map((k) => ({ ...k, employee: e.firstName }))),
        pendingReports,
        pendingDecisions,
      }),
    };
  }
}
