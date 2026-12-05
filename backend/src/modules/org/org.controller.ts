import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RegulationStatus, UserRole } from '@prisma/client';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { Roles } from '../../common/decorators/auth.decorators';
import { User } from '../../common/decorators/user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { MAX_DOC_BYTES } from './doc-text';
import { LibraryService } from './library.service';
import type { Upload } from './library.service';
import {
  AddEmployeeDto,
  BatchDto,
  DepartmentDto,
  FolderDto,
  ManagerDto,
  MoveDto,
  PositionDto,
  ProfileDto,
  ReasonDto,
  RegulationDto,
  RemoveDto,
} from './org.dto';
import { OrgService } from './org.service';

const EDITORS = [UserRole.COMPANY_OWNER, UserRole.MANAGER, UserRole.SUPER_ADMIN];
const OWNERS = [UserRole.COMPANY_OWNER, UserRole.SUPER_ADMIN];
const IMAGE = { limits: { fileSize: 600_000, files: 1 } };
const DOC = { limits: { fileSize: MAX_DOC_BYTES, files: 1 } };

class UploadDto {
  @IsOptional() @IsString() @MaxLength(80) folder?: string;
  @IsOptional() @IsUUID() departmentId?: string;
}

const needFile = (file?: Upload) => {
  if (!file) throw new BadRequestException('FILE_REQUIRED');
  return file;
};

/** The "Company" section: profile, org structure, departments, roles, regulations and knowledge base. */
@ApiTags('Company structure')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('structure/companies/:companyId')
export class OrgController {
  constructor(
    private org: OrgService,
    private library: LibraryService,
  ) {}

  // Overview and profile
  @Get('overview')
  overview(@Param('companyId') companyId: string) {
    return this.org.overview(companyId);
  }

  @Put('profile')
  @Roles(...OWNERS)
  @ApiOperation({ summary: 'Edit the company profile; the AI reads it at once' })
  profile(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: ProfileDto) {
    return this.org.updateProfile(companyId, userId, dto);
  }

  @Post('logo')
  @Roles(...OWNERS)
  @UseInterceptors(FileInterceptor('file', IMAGE))
  logo(@Param('companyId') companyId: string, @User('sub') userId: string, @UploadedFile() file?: Upload) {
    return this.org.setLogo(companyId, userId, needFile(file));
  }

  // Org structure
  @Get('org')
  structure(@Param('companyId') companyId: string) {
    return this.org.structure(companyId);
  }

  @Get('insights')
  insights(@Param('companyId') companyId: string) {
    return this.org.insights(companyId);
  }

  @Get('history')
  @Roles(...EDITORS)
  history(@Param('companyId') companyId: string) {
    return this.org.history(companyId);
  }

  @Post('org/batch')
  @Roles(...EDITORS)
  @ApiOperation({ summary: 'Save the edit mode of the org chart (checked for loops first)' })
  batch(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: BatchDto) {
    return this.org.batch(companyId, userId, dto);
  }

  @Post('versions/:id/restore')
  @Roles(...OWNERS)
  restore(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.org.restore(companyId, userId, id);
  }

  // People
  @Post('employees')
  @Roles(...EDITORS, UserRole.HR)
  addEmployee(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: AddEmployeeDto) {
    return this.org.addEmployee(companyId, userId, dto);
  }

  @Post('employees/:id/photo')
  @Roles(...EDITORS, UserRole.HR)
  @UseInterceptors(FileInterceptor('file', IMAGE))
  photo(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Upload) {
    return this.org.setPhoto(companyId, userId, id, needFile(file));
  }

  @Post('employees/:id/move')
  @Roles(...EDITORS)
  @ApiOperation({ summary: 'Move, promote or demote an employee; the history is kept' })
  move(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveDto) {
    return this.org.moveEmployee(companyId, userId, id, dto);
  }

  @Post('employees/:id/manager')
  @Roles(...EDITORS)
  manager(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ManagerDto) {
    return this.org.changeManager(companyId, userId, id, dto);
  }

  @Post('employees/:id/remove')
  @Roles(...EDITORS)
  @ApiOperation({ summary: 'Take an employee out of the working structure without deleting the history' })
  remove(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveDto) {
    return this.org.removeEmployee(companyId, userId, id, dto);
  }

  @Post('employees/:id/reactivate')
  @Roles(...EDITORS)
  reactivate(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.org.reactivate(companyId, userId, id);
  }

  // Departments
  @Get('departments/:id')
  department(@Param('companyId') companyId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.org.departmentDetail(companyId, id);
  }

  @Post('departments')
  @Roles(...EDITORS)
  createDepartment(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: DepartmentDto) {
    return this.org.createDepartment(companyId, userId, dto);
  }

  @Patch('departments/:id')
  @Roles(...EDITORS)
  updateDepartment(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DepartmentDto) {
    return this.org.updateDepartment(companyId, userId, id, dto);
  }

  @Post('departments/:id/archive')
  @Roles(...EDITORS)
  archiveDepartment(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.org.archiveDepartment(companyId, userId, id, dto.reason);
  }

  @Post('departments/:id/restore')
  @Roles(...EDITORS)
  restoreDepartment(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.org.restoreDepartment(companyId, userId, id);
  }

  // Positions (roles and responsibility)
  @Post('positions')
  @Roles(...EDITORS)
  createPosition(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: PositionDto) {
    return this.org.createPosition(companyId, userId, dto);
  }

  @Patch('positions/:id')
  @Roles(...EDITORS)
  updatePosition(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PositionDto) {
    return this.org.updatePosition(companyId, userId, id, dto);
  }

  @Post('positions/:id/assign/:employeeId')
  @Roles(...EDITORS)
  assign(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
  ) {
    return this.org.assignPosition(companyId, userId, id, employeeId);
  }

  @Post('positions/:id/archive')
  @Roles(...EDITORS)
  archivePosition(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.org.archivePosition(companyId, userId, id, dto.reason);
  }

  // Regulations
  @Get('regulations')
  regulations(@Param('companyId') companyId: string) {
    return this.library.regulations(companyId);
  }

  @Get('regulations/:id')
  regulation(@Param('companyId') companyId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.library.regulation(companyId, id);
  }

  @Post('regulations')
  @Roles(...EDITORS)
  @UseInterceptors(FileInterceptor('file', DOC))
  createRegulation(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: RegulationDto, @UploadedFile() file?: Upload) {
    return this.library.createRegulation(companyId, userId, dto, file);
  }

  @Patch('regulations/:id')
  @Roles(...EDITORS)
  @UseInterceptors(FileInterceptor('file', DOC))
  updateRegulation(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegulationDto,
    @UploadedFile() file?: Upload,
  ) {
    return this.library.updateRegulation(companyId, userId, id, dto, file);
  }

  @Post('regulations/:id/archive')
  @Roles(...EDITORS)
  archiveRegulation(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.library.setRegulationStatus(companyId, userId, id, RegulationStatus.ARCHIVED);
  }

  @Post('regulations/:id/restore')
  @Roles(...EDITORS)
  restoreRegulation(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.library.setRegulationStatus(companyId, userId, id, RegulationStatus.ACTIVE);
  }

  // Knowledge base
  @Get('knowledge/folders')
  folders(@Param('companyId') companyId: string) {
    return this.library.folders(companyId);
  }

  @Post('knowledge/folders')
  @Roles(...EDITORS)
  createFolder(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: FolderDto) {
    return this.library.createFolder(companyId, userId, dto.name);
  }

  @Get('knowledge')
  documents(@Param('companyId') companyId: string, @Query('folder') folder?: string, @Query('q') q?: string) {
    return this.library.documents(companyId, folder?.slice(0, 80), q?.slice(0, 200));
  }

  @Post('knowledge')
  @Roles(...EDITORS, UserRole.HR)
  @UseInterceptors(FileInterceptor('file', DOC))
  upload(@Param('companyId') companyId: string, @User('sub') userId: string, @Body() dto: UploadDto, @UploadedFile() file?: Upload) {
    return this.library.upload(companyId, userId, needFile(file), dto.folder ?? 'company', dto.departmentId);
  }

  @Get('knowledge/:id/file')
  async download(@Param('companyId') companyId: string, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const doc = await this.library.file(companyId, id);
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(Buffer.from(doc.data));
  }

  @Get('knowledge/:id/usage')
  usage(@Param('companyId') companyId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.library.usage(companyId, id);
  }

  @Delete('knowledge/:id')
  @Roles(...EDITORS)
  removeDocument(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.library.remove(companyId, userId, id);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [OrgController],
  providers: [OrgService, LibraryService],
  exports: [OrgService],
})
export class OrgModule {}
