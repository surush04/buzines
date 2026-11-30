import { PartialType } from '@nestjs/swagger';
import { GoalMetric, PlanStatus, ProjectPriority, StrategyStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** null clears the value, undefined leaves it alone. */
const Nullable = () => ValidateIf((_, value) => value !== null && value !== undefined);

export class StrategyDto {
  @IsString() @MinLength(3) @MaxLength(200) title: string;
  @Nullable() @IsString() @MaxLength(20000) description?: string | null;
  @Nullable() @IsString() @MaxLength(500) direction?: string | null;
  @Nullable() @IsString() @MaxLength(2000) desiredResult?: string | null;
  @Nullable() @IsString() @MaxLength(2000) reason?: string | null;
  @Nullable() @IsString() @MaxLength(2000) currentState?: string | null;
  @Nullable() @IsString() @MaxLength(2000) plannedResult?: string | null;
  @IsDateString() startDate: string;
  @IsDateString() endDate: string;
  @Nullable() @IsUUID() ownerId?: string | null;
  @IsOptional() @IsEnum(ProjectPriority) priority?: ProjectPriority;
}

export class UpdateStrategyDto extends PartialType(StrategyDto) {
  @IsOptional() @IsEnum(StrategyStatus) status?: StrategyStatus;
  @IsOptional() @IsBoolean() isMain?: boolean;
  /** Save although other objects are affected. */
  @IsOptional() @IsBoolean() force?: boolean;
}

export class GoalDto {
  @IsUUID() strategyId: string;
  @IsString() @MinLength(3) @MaxLength(200) title: string;
  @Nullable() @IsString() @MaxLength(4000) description?: string | null;
  @Nullable() @IsString() @MaxLength(1000) expectedResult?: string | null;
  @IsOptional() @IsEnum(GoalMetric) metric?: GoalMetric;
  @Nullable() @IsNumber() startValue?: number | null;
  @Nullable() @IsNumber() targetValue?: number | null;
  @Nullable() @IsNumber() currentValue?: number | null;
  @Nullable() @IsString() @MaxLength(20) unit?: string | null;
  @Nullable() @IsDateString() deadline?: string | null;
  @Nullable() @IsUUID() ownerId?: string | null;
  @IsOptional() @IsEnum(ProjectPriority) priority?: ProjectPriority;
  @IsOptional() @IsInt() @Min(1) @Max(10) weight?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true }) kpiIds?: string[];
}

export class UpdateGoalDto extends PartialType(GoalDto) {
  @IsOptional() @IsIn(['ACTIVE', 'DONE', 'CANCELLED']) status?: string;
}

export class PlanDto {
  @IsString() @MinLength(3) @MaxLength(200) title: string;
  @Nullable() @IsString() @MaxLength(4000) description?: string | null;
  @IsDateString() startDate: string;
  @IsDateString() endDate: string;
  @Nullable() @IsUUID() ownerId?: string | null;
  @IsOptional() @IsEnum(ProjectPriority) priority?: ProjectPriority;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @IsUUID(undefined, { each: true }) goalIds: string[];
}

export class UpdatePlanDto extends PartialType(PlanDto) {
  @IsOptional() @IsEnum(PlanStatus) status?: PlanStatus;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
  @IsOptional() @IsBoolean() force?: boolean;
}

export class RoadmapProjectDto {
  @Nullable() @IsUUID() planId?: string | null;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() deadline?: string;
  @Nullable() @IsUUID() dependsOnId?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
  /** Move open task deadlines together with the project. */
  @IsOptional() @IsBoolean() shiftTasks?: boolean;
  @IsOptional() @IsBoolean() force?: boolean;
}

export class NewTaskDto {
  @IsUUID() projectId: string;
  @IsString() @MinLength(3) @MaxLength(200) title: string;
  @Nullable() @IsUUID() employeeId?: string | null;
  @IsDateString() deadline: string;
  @IsOptional() @IsInt() @Min(1) @Max(10) weight?: number;
}

export class NewTasksDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => NewTaskDto) tasks: NewTaskDto[];
}

export class FinancePlanDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month: string;
  @IsNumber() @Min(0) revenue: number;
  @IsNumber() @Min(0) expenses: number;
  @IsIn(['TJS', 'USD', 'RUB']) currency: string;
}

export class FinancePlansDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => FinancePlanDto) months: FinancePlanDto[];
}

export class DraftDto {
  @IsString() @MinLength(3) @MaxLength(20000) text: string;
}
