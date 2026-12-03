import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Injectable,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsArray, IsOptional, IsString } from 'class-validator';
import { Roles, RequiresManagement } from '../../common/decorators/auth.decorators';
import { User } from '../../common/decorators/user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AppLang } from '../../infrastructure/ai/business-context.service';
import { CompanyAccessService } from '../bos/access.service';
import type { Period } from '../dashboard/overview';
import {
  DraftDto,
  FinancePlansDto,
  GoalDto,
  NewTasksDto,
  PlanDto,
  RoadmapProjectDto,
  StrategyDto,
  UpdateGoalDto,
  UpdatePlanDto,
  UpdateStrategyDto,
} from './strategy.dto';
import { StrategyService } from './strategy.service';

const PERIODS = { month: 'month', quarter: 'quarter', year: 'year' } as const;
const LANGS = { tg: 'tg', ru: 'ru', en: 'en' } as const;
const KINDS = { strategy: 'strategy', goal: 'goal', plan: 'plan', project: 'project' } as const;

class ProposeDto {
  @IsOptional() @IsArray() @IsString({ each: true }) keys?: string[];
}

/** Every route is about one company, so access is checked once for all of them. */
@Injectable()
export class CompanyMemberGuard implements CanActivate {
  constructor(private access: CompanyAccessService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    await this.access.assertDirectorCompany(req.user.sub, req.user.role, req.params.companyId);
    return true;
  }
}

@ApiTags('Strategy')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, CompanyMemberGuard)
@Roles(UserRole.COMPANY_OWNER, UserRole.MANAGER, UserRole.SUPER_ADMIN)
@Controller('strategy/companies/:companyId')
export class StrategyController {
  constructor(private strategy: StrategyService) {}

  @Get()
  @ApiOperation({ summary: 'Strategy page: chain, goals, KPI, analysis and roadmap' })
  page(
    @Param('companyId') companyId: string,
    @Query('year', new ParseIntPipe({ optional: true })) year?: number,
    @Query('strategyId') strategyId?: string,
    @Query('period', new ParseEnumPipe(PERIODS, { optional: true })) period?: Period,
    @Query('lang', new ParseEnumPipe(LANGS, { optional: true })) lang?: AppLang,
    @Query('tz') tz?: string,
  ) {
    return this.strategy.page(companyId, { year, strategyId, period, lang, tz });
  }

  @Get('history/:kind/:id')
  history(@Param('companyId') companyId: string, @Param('kind', new ParseEnumPipe(KINDS)) kind: string, @Param('id') id: string) {
    return this.strategy.history(companyId, kind, id);
  }

  @Post('draft')
  @ApiOperation({ summary: 'Draft a strategy from text; nothing is saved' })
  draft(@Param('companyId') companyId: string, @Body() dto: DraftDto, @Query('lang', new ParseEnumPipe(LANGS, { optional: true })) lang?: AppLang) {
    return this.strategy.draft(companyId, dto.text, lang ?? 'ru');
  }

  @Post('strategies')
  createStrategy(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: StrategyDto) {
    return this.strategy.createStrategy(companyId, userId, dto);
  }

  @Patch('strategies/:id')
  updateStrategy(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string, @Body() dto: UpdateStrategyDto) {
    return this.strategy.updateStrategy(companyId, userId, id, dto);
  }

  @Delete('strategies/:id')
  removeStrategy(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string, @Query('force') force?: string) {
    return this.strategy.removeStrategy(companyId, userId, id, force === 'true');
  }

  @Post('strategies/:id/duplicate')
  duplicate(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string) {
    return this.strategy.duplicateStrategy(companyId, userId, id);
  }

  @Post('strategies/:id/propose-tasks')
  @ApiOperation({ summary: 'Turn recommendations into task proposals; nothing is created' })
  propose(
    @Param('companyId') companyId: string,
    @Param('id') id: string,
    @Body() dto: ProposeDto,
    @Query('lang', new ParseEnumPipe(LANGS, { optional: true })) lang?: AppLang,
  ) {
    return this.strategy.proposeTasks(companyId, id, dto.keys, lang ?? 'ru');
  }

  @Post('tasks')
  createTasks(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: NewTasksDto) {
    return this.strategy.createTasks(companyId, userId, dto);
  }

  @Post('goals')
  createGoal(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: GoalDto) {
    return this.strategy.createGoal(companyId, userId, dto);
  }

  @Patch('goals/:id')
  updateGoal(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string, @Body() dto: UpdateGoalDto) {
    return this.strategy.updateGoal(companyId, userId, id, dto);
  }

  @Delete('goals/:id')
  removeGoal(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string) {
    return this.strategy.removeGoal(companyId, userId, id);
  }

  @Post('plans')
  createPlan(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: PlanDto) {
    return this.strategy.createPlan(companyId, userId, dto);
  }

  @Patch('plans/:id')
  updatePlan(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string, @Body() dto: UpdatePlanDto) {
    return this.strategy.updatePlan(companyId, userId, id, dto);
  }

  @Delete('plans/:id')
  removePlan(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string, @Query('force') force?: string) {
    return this.strategy.removePlan(companyId, userId, id, force === 'true');
  }

  @Patch('projects/:id')
  @ApiOperation({ summary: 'Dates, plan, order and dependency of a project' })
  updateProject(@Param('companyId') companyId: string, @Param('id') id: string, @User('sub') userId: string, @Body() dto: RoadmapProjectDto) {
    return this.strategy.updateProject(companyId, userId, id, dto);
  }

  @RequiresManagement()
  @Put('finance-plan')
  financePlan(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: FinancePlansDto) {
    return this.strategy.saveFinancePlan(companyId, userId, dto);
  }
}
