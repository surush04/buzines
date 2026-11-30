import { Controller, Get, Param, ParseEnumPipe, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { UserRole } from '@prisma/client';
import { User } from '../../common/decorators/user.decorator';
import { CompanyAccessService } from '../bos/access.service';
import { HomeService } from './home.service';
import { OverviewService } from './overview.service';
import type { Period } from './overview';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

const PERIODS = { month: 'month', quarter: 'quarter', year: 'year' } as const;

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private dashboardService: DashboardService,
    private overviewService: OverviewService,
    private homeService: HomeService,
    private access: CompanyAccessService,
  ) {}

  @Get('companies/:companyId/home')
  @ApiOperation({ summary: 'Owner home page: greeting, finance, projects, recommendations, AI state' })
  async home(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
    @Query('period', new ParseEnumPipe(PERIODS, { optional: true })) period?: Period,
    @Query('tz') tz?: string,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.homeService.home(companyId, userId, period ?? 'month', tz);
  }

  @Get('companies/:companyId/overview')
  @ApiOperation({ summary: 'Finance, projects, team efficiency and alerts for a period' })
  async overview(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
    @Query('period', new ParseEnumPipe(PERIODS, { optional: true })) period?: Period,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.overviewService.overview(companyId, period);
  }

  @Get('companies/:companyId')
  @ApiOperation({ summary: 'Executive dashboard with KPIs and charts' })
  async getExecutive(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.dashboardService.getExecutiveDashboard(companyId);
  }

  @Get('companies/:companyId/manager')
  @ApiOperation({ summary: 'Manager dashboard with team details' })
  async getManager(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.dashboardService.getManagerDashboard(companyId);
  }
}
