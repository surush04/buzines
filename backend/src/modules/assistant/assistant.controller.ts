import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Roles } from '../../common/decorators/auth.decorators';
import { User } from '../../common/decorators/user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CompanyAccessService } from '../bos/access.service';
import { AssistantService } from './assistant.service';

class SendDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  text: string;

  @ApiPropertyOptional({ description: 'Start the dialogue in the context of a strategy' })
  @IsOptional()
  @IsUUID()
  strategyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

class DocumentDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(60000)
  text: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  strategyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

class DecideDto {
  @ApiProperty()
  @IsBoolean()
  approve: boolean;

  @ApiPropertyOptional({ description: 'Place a created project on the home page' })
  @IsOptional()
  @IsBoolean()
  showOnPage?: boolean;
}

@ApiTags('AI Assistant')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.COMPANY_OWNER, UserRole.MANAGER, UserRole.SUPER_ADMIN)
@Controller('assistant/companies/:companyId')
export class AssistantController {
  constructor(
    private assistant: AssistantService,
    private access: CompanyAccessService,
  ) {}

  @Get('conversations')
  async list(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
    @Query('strategyId') strategyId?: string,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.assistant.listConversations(companyId, userId, strategyId);
  }

  @Get('conversations/:id')
  async messages(
    @Param('companyId') companyId: string,
    @Param('id') id: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.assistant.messages(companyId, userId, id);
  }

  @Delete('conversations/:id')
  async remove(
    @Param('companyId') companyId: string,
    @Param('id') id: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.assistant.removeConversation(companyId, userId, id);
  }

  @Post('messages')
  @ApiOperation({ summary: 'Ask the assistant; changes are only proposed' })
  async send(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
    @Body() dto: SendDto,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.assistant.send(companyId, userId, dto.text.trim(), dto.conversationId, dto.strategyId);
  }

  @Post('messages/:id/decide')
  @ApiOperation({ summary: 'Confirm or cancel a proposed change' })
  async decide(
    @Param('companyId') companyId: string,
    @Param('id') id: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
    @Body() dto: DecideDto,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.assistant.decide(companyId, userId, id, dto.approve, dto.showOnPage);
  }

  @Post('documents')
  @ApiOperation({ summary: 'Add a text document to the knowledge base and analyse it' })
  async document(
    @Param('companyId') companyId: string,
    @User('sub') userId: string,
    @User('role') role: UserRole,
    @Body() dto: DocumentDto,
  ) {
    await this.access.assertDirectorCompany(userId, role, companyId);
    return this.assistant.addDocument(companyId, userId, dto.name, dto.text, dto.conversationId, dto.strategyId);
  }
}
