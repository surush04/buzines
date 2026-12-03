import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BillingService } from '../billing/billing.service';
import { profitOf } from '../dashboard/overview';
import {
  CreateCompanyDto,
  CreateDepartmentDto,
  CreateEmployeeDto,
  CreateProjectDto,
  UpdateAiSettingsDto,
  UpdateCompanySettingsDto,
  OnboardingDto,
  UpdateBusinessProfileDto,
  FinancePeriodDto,
  UpdateProjectDto,
} from './dto/company.dto';
import { ProjectStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

@Injectable()
export class CompanyService {
  constructor(
    private prisma: PrismaService,
    private billing: BillingService,
  ) {}

  async createCompany(ownerId: string, dto: CreateCompanyDto) {
    await this.billing.assertCompanyLimit(ownerId);
    return this.prisma.company.create({
      data: {
        ...dto,
        ownerId,
        settings: { create: {} },
        aiSettings: { create: {} },
      },
      include: { settings: true, aiSettings: true },
    });
  }

  async getCompanies(ownerId: string) {
    return this.prisma.company.findMany({
      where: { ownerId },
      include: {
        _count: { select: { employees: true, projects: true, departments: true } },
      },
    });
  }

  async getCompany(companyId: string, userId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, ownerId: userId },
      include: {
        departments: { include: { _count: { select: { employees: true } } } },
        settings: true,
        aiSettings: true,
        integrations: true,
      },
    });
    if (!company) throw new NotFoundException('Company not found');
    return company;
  }

  async createDepartment(companyId: string, userId: string, dto: CreateDepartmentDto) {
    await this.verifyOwnership(companyId, userId);
    return this.prisma.department.create({
      data: { ...dto, companyId },
    });
  }

  async createEmployee(companyId: string, userId: string, dto: CreateEmployeeDto) {
    await this.verifyOwnership(companyId, userId);
    await this.billing.assertEmployeeLimit(companyId);
    const { skills, password, ...employeeData } = dto;
    const email = employeeData.email.toLowerCase().trim();
    const loginPassword = password?.trim() || 'Worker123!';

    const existing = await this.prisma.employee.findFirst({
      where: { companyId, email },
    });
    if (existing) {
      throw new ConflictException(
        `Коргар бо email «${email}» аллакай вуҷуд дорад. Email-и дигар истифода баред.`,
      );
    }

    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new ConflictException(`Email «${email}» аллакай барои login истифода мешавад.`);
    }

    try {
      const passwordHash = await bcrypt.hash(loginPassword, 12);
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName: employeeData.firstName,
          lastName: employeeData.lastName,
          role: UserRole.EMPLOYEE,
        },
      });

      const employee = await this.prisma.employee.create({
        data: {
          ...employeeData,
          email,
          companyId,
          userId: user.id,
          skills: skills?.length
            ? { create: skills.map((name) => ({ name })) }
            : undefined,
          aiProfile: { create: {} },
        },
        include: { skills: true, aiProfile: true, department: true },
      });

      return { ...employee, loginEmail: email, loginPassword };
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: string }).code === 'P2002'
      ) {
        throw new ConflictException(
          `Коргар бо email «${email}» аллакай вуҷуд дорад. Email-и дигар истифода баред.`,
        );
      }
      throw err;
    }
  }

  async getEmployees(companyId: string, userId: string) {
    await this.verifyOwnership(companyId, userId);
    return this.prisma.employee.findMany({
      where: { companyId },
      include: {
        skills: true,
        aiProfile: true,
        kpis: true,
        department: true,
        manager: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { firstName: 'asc' },
    });
  }

  async getEmployee(companyId: string, employeeId: string, userId: string) {
    await this.verifyOwnership(companyId, userId);
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, companyId },
      include: {
        skills: true,
        aiProfile: true,
        department: true,
        taskAssignments: {
          include: { task: { include: { project: true } } },
          orderBy: { assignedAt: 'desc' },
          take: 20,
        },
        performanceMetrics: { orderBy: { date: 'desc' }, take: 30 },
      },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }

  async createProject(companyId: string, userId: string, dto: CreateProjectDto) {
    await this.verifyOwnership(companyId, userId);
    const people = [...new Set([dto.ownerId, ...(dto.team ?? [])].filter((id): id is string => !!id))];
    const known = await this.prisma.employee.count({ where: { companyId, id: { in: people } } });
    if (known !== people.length) throw new BadRequestException('Unknown employee');
    if (dto.planId && !(await this.prisma.strategyPlan.count({ where: { id: dto.planId, companyId } }))) {
      throw new BadRequestException('Unknown plan');
    }
    if (dto.startDate && new Date(dto.startDate) > new Date(dto.deadline)) {
      throw new BadRequestException('Start date is after the deadline');
    }
    const project = await this.prisma.project.create({
      data: {
        name: dto.name,
        description: dto.description,
        deadline: new Date(dto.deadline),
        priority: dto.priority,
        departmentId: dto.departmentId,
        companyId,
        status: ProjectStatus.PLANNING,
        goal: dto.goal,
        expectedResult: dto.expectedResult,
        ownerId: dto.ownerId,
        team: dto.team ?? [],
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        budget: dto.budget,
        kpi: dto.kpi,
        planId: dto.planId,
      },
    });
    await this.prisma.calendarEvent.create({
      data: { companyId, title: project.name, type: 'DEADLINE', startAt: project.deadline, projectId: project.id },
    });
    return project;
  }

  async updateProject(companyId: string, userId: string, projectId: string, dto: UpdateProjectDto) {
    await this.verifyOwnership(companyId, userId);
    const { count } = await this.prisma.project.updateMany({
      where: { id: projectId, companyId },
      data: { status: dto.status, showOnPage: dto.showOnPage },
    });
    if (!count) throw new NotFoundException('Project not found');
    if (dto.showOnPage !== undefined) {
      await this.prisma.adminDirective.updateMany({ where: { projectId, companyId }, data: { showOnPage: dto.showOnPage } });
    }
    return this.prisma.project.findUnique({ where: { id: projectId } });
  }

  async setPin(companyId: string, userId: string, projectId: string, pinned: boolean) {
    await this.verifyOwnership(companyId, userId);
    const project = await this.prisma.project.findFirst({ where: { id: projectId, companyId }, select: { id: true } });
    if (!project) throw new NotFoundException('Project not found');
    if (pinned) {
      await this.prisma.pinnedProject.upsert({
        where: { userId_projectId: { userId, projectId } },
        create: { userId, projectId },
        update: {},
      });
    } else {
      await this.prisma.pinnedProject.deleteMany({ where: { userId, projectId } });
    }
    return { projectId, pinned };
  }

  async getProjects(companyId: string, userId: string) {
    await this.verifyOwnership(companyId, userId);
    return this.prisma.project.findMany({
      where: { companyId },
      include: {
        _count: { select: { tasks: true } },
        department: { select: { id: true, name: true } },
        tasks: {
          select: { status: true, weight: true, deadline: true, completionReports: { select: { status: true } } },
        },
      },
      orderBy: { deadline: 'asc' },
    });
  }

  async updateSettings(
    companyId: string,
    userId: string,
    dto: UpdateCompanySettingsDto,
  ) {
    await this.verifyOwnership(companyId, userId);
    const { timezone, ...settings } = dto;
    if (timezone) await this.prisma.company.update({ where: { id: companyId }, data: { timezone } });
    return this.prisma.companySettings.update({
      where: { companyId },
      data: settings,
    });
  }

  async updateAiSettings(
    companyId: string,
    userId: string,
    dto: UpdateAiSettingsDto,
  ) {
    await this.verifyOwnership(companyId, userId);
    return this.prisma.aiSettings.update({
      where: { companyId },
      data: dto as Record<string, unknown>,
    });
  }

  async completeOnboarding(companyId: string, userId: string, dto: OnboardingDto) {
    await this.verifyOwnership(companyId, userId);

    const businessContext = this.buildBusinessContext(dto);

    await this.prisma.company.update({
      where: { id: companyId },
      data: {
        name: dto.companyName,
        industry: dto.industry,
        businessType: dto.businessModel ?? dto.businessType,
        description: dto.description,
        teamSize: dto.teamSize ?? undefined,
        onboardingDone: true,
      },
    });

    await this.prisma.aiSettings.update({
      where: { companyId },
      data: {
        businessContext,
        autonomyLevel: (dto.autonomyLevel as 'FULL_AUTONOMY' | 'ADVISOR') ?? 'FULL_AUTONOMY',
      },
    });

    await this.prisma.companySettings.update({
      where: { companyId },
      data: { language: dto.language ?? 'ru' },
    });

    return this.getCompany(companyId, userId);
  }

  private onboardingSection(
    lang: string | undefined,
    ru: string,
    tg: string,
    en: string,
  ): string {
    if (lang === 'en') return en;
    if (lang === 'tg') return tg;
    return ru;
  }

  private buildBusinessContext(dto: OnboardingDto): string {
    const lang = dto.language ?? 'ru';
    const section = (title: string, value?: string) => {
      const text = value?.trim();
      if (!text) return null;
      return `=== ${title} ===\n${text}`;
    };

    const sections = [
      section(
        this.onboardingSection(lang, 'ОПИСАНИЕ БИЗНЕСА', 'ТАВСИФИ БИЗНЕС', 'BUSINESS DESCRIPTION'),
        dto.description,
      ),
      section(
        this.onboardingSection(lang, 'ЛОКАЦИЯ И РЫНОК', 'ҶОЙГАҲ ВА БОЗОР', 'LOCATION & MARKET'),
        `${dto.location.trim()}\n${this.onboardingSection(lang, 'Модель', 'Модел', 'Model')}: ${dto.businessModel}`,
      ),
      section(
        this.onboardingSection(lang, 'ПРОДУКТЫ И УСЛУГИ', 'МАҲСУЛОТ ВА ХИЗМАТРАСОНИҲО', 'PRODUCTS & SERVICES'),
        dto.products,
      ),
      section(
        this.onboardingSection(lang, 'КЛИЕНТЫ И АУДИТОРИЯ', 'МУШТАРИЁН', 'CUSTOMERS'),
        dto.customers,
      ),
      section(
        this.onboardingSection(lang, 'КАНАЛЫ ПРОДАЖ', 'КАНАЛҲОИ ФУРӮӢШ', 'SALES CHANNELS'),
        dto.salesChannels,
      ),
      section(
        this.onboardingSection(lang, 'КОНКУРЕНТЫ', 'РАҚИБОН', 'COMPETITORS'),
        dto.competitors,
      ),
      section(
        this.onboardingSection(lang, 'ТЕКУЩЕЕ СОСТОЯНИЕ', 'ҲОЛАТИ ҲОЗИРА', 'CURRENT STATE'),
        dto.currentState,
      ),
      section(
        this.onboardingSection(lang, 'СТРУКТУРА КОМАНДЫ И РОЛИ', 'САХТАМОНИ ДАСТА', 'TEAM STRUCTURE'),
        dto.teamStructure,
      ),
      section(
        this.onboardingSection(lang, 'ПРОЦЕССЫ И РАБОЧИЙ ДЕНЬ', 'РАВАНДИ КОР', 'WORK PROCESSES'),
        dto.workProcesses,
      ),
      dto.toolsAndSystems?.trim()
        ? section(
            this.onboardingSection(lang, 'ИНСТРУМЕНТЫ И СИСТЕМЫ', 'АБЗОРҲО ВА СИСТЕМАҲО', 'TOOLS & SYSTEMS'),
            dto.toolsAndSystems,
          )
        : null,
      section(
        this.onboardingSection(lang, 'ЦЕЛИ', 'МАҚСАДҲО', 'GOALS'),
        dto.goals,
      ),
      section(
        this.onboardingSection(lang, 'ПРОБЛЕМЫ И ПРЕПЯТСТВИЯ', 'МУШКИЛИҲО', 'CHALLENGES'),
        dto.challenges,
      ),
      section(
        this.onboardingSection(lang, 'KPI И МЕТРИКИ', 'KPI ВА МЕТРИКАҲО', 'KPI & METRICS'),
        dto.kpis,
      ),
      dto.seasonality?.trim()
        ? section(
            this.onboardingSection(lang, 'СЕЗОННОСТЬ', 'МУВОФИҚИЯТ', 'SEASONALITY'),
            dto.seasonality,
          )
        : null,
      section(
        this.onboardingSection(lang, 'ОБЩЕНИЕ С КЛИЕНТАМИ', 'АЛОҚА БО МУШТАРИЁН', 'CUSTOMER COMMUNICATION'),
        dto.customerCommunication,
      ),
      section(
        this.onboardingSection(lang, 'ОЖИДАНИЯ ОТ СОТРУДНИКОВ', 'ИНТИЗОРИЯТ АЗ КОРМАНДО', 'EMPLOYEE EXPECTATIONS'),
        dto.employeeExpectations,
      ),
      dto.businessContext?.trim()
        ? section(
            this.onboardingSection(lang, 'ДОПОЛНИТЕЛЬНО', 'ИЛОВАГӢ', 'ADDITIONAL NOTES'),
            dto.businessContext,
          )
        : null,
    ];

    return sections.filter(Boolean).join('\n\n');
  }

  async updateBusinessProfile(
    companyId: string,
    userId: string,
    dto: UpdateBusinessProfileDto,
  ) {
    await this.verifyOwnership(companyId, userId);

    if (dto.description !== undefined) {
      await this.prisma.company.update({
        where: { id: companyId },
        data: { description: dto.description },
      });
    }

    const aiData: Record<string, unknown> = {};
    if (dto.businessContext !== undefined) aiData.businessContext = dto.businessContext;
    if (dto.autonomyLevel !== undefined) aiData.autonomyLevel = dto.autonomyLevel;

    if (Object.keys(aiData).length) {
      await this.prisma.aiSettings.update({ where: { companyId }, data: aiData });
    }

    return this.getCompany(companyId, userId);
  }

  async resetOperationalData(companyId: string, userId: string) {
    await this.verifyOwnership(companyId, userId);

    await this.prisma.$transaction([
      this.prisma.verificationReview.deleteMany({ where: { report: { companyId } } }),
      this.prisma.completionReport.deleteMany({ where: { companyId } }),
      this.prisma.workflowRun.deleteMany({ where: { companyId } }),
      this.prisma.workflowDefinition.deleteMany({ where: { companyId } }),
      this.prisma.aiOperation.deleteMany({ where: { companyId } }),
      this.prisma.auditEvent.deleteMany({ where: { companyId } }),
      this.prisma.taskResponse.deleteMany({ where: { employee: { companyId } } }),
      this.prisma.notification.deleteMany({ where: { employee: { companyId } } }),
      this.prisma.message.deleteMany({ where: { employee: { companyId } } }),
      this.prisma.taskAssignment.deleteMany({ where: { employee: { companyId } } }),
      this.prisma.task.deleteMany({ where: { project: { companyId } } }),
      this.prisma.adminDirective.deleteMany({ where: { companyId } }),
      this.prisma.project.deleteMany({ where: { companyId } }),
      this.prisma.dailyPlan.deleteMany({ where: { employee: { companyId } } }),
      this.prisma.aiRecommendation.deleteMany({ where: { companyId } }),
    ]);

    return { reset: true, message: 'Маълумоти операативӣ тоза шуд. Бизнес профил ва коргарон боқӣ монданд.' };
  }

  async getFinance(companyId: string, userId: string) {
    await this.verifyOwnership(companyId, userId);
    const [settings, rows] = await Promise.all([
      this.prisma.companySettings.findUnique({ where: { companyId }, select: { marginMethod: true } }),
      this.prisma.financePeriod.findMany({ where: { companyId }, orderBy: { month: 'asc' } }),
    ]);
    const method = settings?.marginMethod ?? 'OPERATING';
    return rows.map((row) => {
      const profit = profitOf([row], method);
      return { ...row, method, profit, margin: profit !== null && row.revenue ? (profit / row.revenue) * 100 : null };
    });
  }

  async saveFinance(companyId: string, userId: string, dto: FinancePeriodDto) {
    await this.verifyOwnership(companyId, userId);
    const { month, expenseItems = [], cogs = null, taxes = null, ...rest } = dto;
    if (cogs !== null && cogs > dto.expenses + 0.005) {
      throw new BadRequestException('Cost of goods exceeds total expenses');
    }
    const split = expenseItems.reduce((sum, i) => sum + i.amount, 0);
    if (split > dto.expenses + 0.005) {
      throw new BadRequestException('Expense categories exceed total expenses');
    }
    const values = { ...rest, cogs, taxes, expenseItems: expenseItems.map(({ name, amount }) => ({ name, amount })) };
    return this.prisma.financePeriod.upsert({
      where: { companyId_month: { companyId, month } },
      create: { companyId, month, ...values },
      update: values,
    });
  }

  async deleteFinance(companyId: string, userId: string, month: string) {
    await this.verifyOwnership(companyId, userId);
    const { count } = await this.prisma.financePeriod.deleteMany({ where: { companyId, month } });
    if (!count) throw new NotFoundException('Finance period not found');
    return { deleted: true, month };
  }

  private async verifyOwnership(companyId: string, userId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, ownerId: userId },
    });
    if (!company) throw new ForbiddenException('Access denied');
  }
}
