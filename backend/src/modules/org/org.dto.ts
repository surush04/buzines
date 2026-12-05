import { DepartmentKind, EmployeeStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

const TEXT = 4000;

export class ProfileDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) description?: string;
  @IsOptional() @IsString() @MaxLength(160) industry?: string;
  @IsOptional() @IsString() @MaxLength(160) businessType?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(120) country?: string;
  @IsOptional() @IsString() @MaxLength(120) city?: string;
  @IsOptional() @IsString() @MaxLength(60) phone?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(300) website?: string;
  @IsOptional() @IsString() @MaxLength(8) currency?: string;
  @IsOptional() @IsString() @MaxLength(60) timezone?: string;
  /** YYYY-MM-DD, or "" to clear */
  @IsOptional() @IsString() @MaxLength(10) foundedAt?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) products?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) audience?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) problem?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) advantage?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) directions?: string;
}

export class DepartmentDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) description?: string;
  @IsOptional() @IsEnum(DepartmentKind) kind?: DepartmentKind;
  @IsOptional() @IsUUID() managerId?: string | null;
  @IsOptional() @IsUUID() parentId?: string | null;
  @IsOptional() @IsString() @MaxLength(TEXT) functions?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) responsibility?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsUUID('all', { each: true }) employeeIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(160, { each: true }) kpis?: string[];
}

export class PositionDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) title?: string;
  @IsOptional() @IsUUID() departmentId?: string | null;
  @IsOptional() @IsUUID() reportsToId?: string | null;
  @IsOptional() @IsUUID() employeeId?: string | null;
  @IsOptional() @IsString() @MaxLength(TEXT) responsibilities?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) authorities?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) requirements?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) responsibility?: string;
  @IsOptional() @IsBoolean() isHead?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(160, { each: true }) kpis?: string[];
}

export class AddEmployeeDto {
  /** Link an existing profile instead of creating a new one */
  @IsOptional() @IsUUID() existingId?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;
  @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(60) phone?: string;
  @IsOptional() @IsUUID() positionId?: string;
  /** Job title when no position is chosen */
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsUUID() departmentId?: string | null;
  @IsOptional() @IsUUID() managerId?: string | null;
  @IsOptional() @IsDateString() hiredAt?: string;
  @IsOptional() @IsEnum(EmployeeStatus) status?: EmployeeStatus;
  @IsOptional() @IsString() @MaxLength(TEXT) duties?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) authorities?: string;
}

export class MoveDto {
  @IsIn(['MOVE', 'PROMOTE', 'DEMOTE']) kind: 'MOVE' | 'PROMOTE' | 'DEMOTE';
  @IsOptional() @IsUUID() departmentId?: string | null;
  @IsOptional() @IsUUID() positionId?: string | null;
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsUUID() managerId?: string | null;
  @IsOptional() @IsString() @MaxLength(TEXT) duties?: string;
  @IsOptional() @IsString() @MaxLength(TEXT) authorities?: string;
  @IsOptional() @IsDateString() effectiveAt?: string;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class ManagerDto {
  @IsOptional() @IsUUID() managerId?: string | null;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class RemoveDto {
  @IsIn(['INACTIVE', 'TERMINATE']) mode: 'INACTIVE' | 'TERMINATE';
  /** New owner of unfinished tasks and projects */
  @IsOptional() @IsUUID() successorId?: string;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class ReasonDto {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

class EmployeeMove {
  @IsUUID() id: string;
  @IsOptional() @IsUUID() managerId?: string | null;
  @IsOptional() @IsUUID() departmentId?: string | null;
}

class DepartmentMove {
  @IsUUID() id: string;
  @IsOptional() @IsUUID() parentId?: string | null;
  @IsOptional() @IsUUID() managerId?: string | null;
}

class PositionMove {
  @IsUUID() id: string;
  @IsOptional() @IsUUID() reportsToId?: string | null;
  @IsOptional() @IsUUID() departmentId?: string | null;
}

/** Changes made in the edit mode of the org chart, saved together. */
export class BatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => EmployeeMove) employees?: EmployeeMove[];
  @IsOptional() @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => DepartmentMove) departments?: DepartmentMove[];
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => PositionMove) positions?: PositionMove[];
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class RegulationDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(60_000) content?: string;
  @IsOptional() @IsUUID() departmentId?: string | null;
  @IsOptional() @IsUUID() positionId?: string | null;
  @IsOptional() @IsUUID() responsibleId?: string | null;
  /** YYYY-MM-DD, or "" to clear */
  @IsOptional() @IsString() @MaxLength(10) effectiveAt?: string;
}

export class FolderDto {
  @IsString() @MinLength(1) @MaxLength(80) name: string;
}
