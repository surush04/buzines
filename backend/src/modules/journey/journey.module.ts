import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsIn, IsObject, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { AiModule } from '../../infrastructure/ai/ai.module';
import { Roles } from '../../common/decorators/auth.decorators';
import { User } from '../../common/decorators/user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { AnalysisService } from './analysis.service';
import { ChatService, ChatSettings } from './chat.service';
import { DiagnosticsService } from './diagnostics.service';
import { MAX_FILE_BYTES } from './files';
import { ProvisionService } from './provision.service';
import type { Lang } from './questions';

const LANGS = ['ru', 'tg', 'en'];

class LangDto {
  @IsIn(LANGS)
  lang: Lang;
}

class SendDto extends LangDto {
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  text: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID(undefined, { each: true })
  attachmentIds?: string[];
}

class RenameDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;
}

class SettingsDto implements ChatSettings {
  @IsOptional()
  @IsIn(['business', 'friendly', 'direct'])
  style?: ChatSettings['style'];

  @IsOptional()
  @IsIn(['short', 'normal', 'detailed'])
  length?: ChatSettings['length'];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  instructions?: string;
}

class UploadDto {
  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

class StartDto extends LangDto {
  @IsOptional()
  @IsUUID()
  sourceConversationId?: string;
}

class KeyDto {
  @IsString()
  @MaxLength(60)
  key: string;
}

class AnswerDto extends KeyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  text: string;
}

class GoToDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  key?: string;
}

class ProposalDto {
  @IsObject()
  proposal: Record<string, unknown>;
}

class PositionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  responsibilities?: string;

  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsUUID()
  employeeId?: string | null;
}

@ApiTags('AI Assistant chat')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Roles(UserRole.COMPANY_OWNER, UserRole.MANAGER, UserRole.SUPER_ADMIN)
@Controller('chat')
export class ChatController {
  constructor(private chat: ChatService) {}

  @Get('conversations')
  list(@User('sub') userId: string) {
    return this.chat.list(userId);
  }

  @Get('conversations/:id')
  messages(@User('sub') userId: string, @Param('id') id: string) {
    return this.chat.messages(userId, id);
  }

  @Patch('conversations/:id')
  rename(@User('sub') userId: string, @Param('id') id: string, @Body() dto: RenameDto) {
    return this.chat.rename(userId, id, dto.title.trim());
  }

  @Delete('conversations/:id')
  remove(@User('sub') userId: string, @Param('id') id: string) {
    return this.chat.remove(userId, id);
  }

  @Post('messages')
  send(@User('sub') userId: string, @Body() dto: SendDto) {
    return this.chat.send(userId, dto.text.trim(), dto.lang, dto.conversationId, dto.attachmentIds);
  }

  @Post('conversations/:id/retry')
  retry(@User('sub') userId: string, @Param('id') id: string, @Body() dto: LangDto) {
    return this.chat.retry(userId, id, dto.lang);
  }

  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  upload(
    @User('sub') userId: string,
    @UploadedFile() file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @Body() dto: UploadDto,
  ) {
    if (!file) throw new BadRequestException('FILE_REQUIRED');
    return this.chat.upload(userId, file, dto.conversationId);
  }

  @Get('settings')
  settings(@User('sub') userId: string) {
    return this.chat.settings(userId);
  }

  @Put('settings')
  saveSettings(@User('sub') userId: string, @Body() dto: SettingsDto) {
    return this.chat.saveSettings(userId, dto);
  }

  @Get('notifications')
  notifications(@User('sub') userId: string) {
    return this.chat.notifications(userId);
  }

  @Post('notifications/read')
  @HttpCode(200)
  read(@User('sub') userId: string) {
    return this.chat.readNotifications(userId);
  }
}

@ApiTags('AI Management diagnostics')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Roles(UserRole.COMPANY_OWNER)
@Controller('diagnostics')
export class DiagnosticsController {
  constructor(
    private diagnostics: DiagnosticsService,
    private analysis: AnalysisService,
    private provision: ProvisionService,
  ) {}

  @Get('current')
  async current(@User('sub') userId: string) {
    return { session: await this.diagnostics.current(userId) };
  }

  @Post()
  start(@User('sub') userId: string, @Body() dto: StartDto) {
    return this.diagnostics.start(userId, dto.lang, dto.sourceConversationId);
  }

  @Get(':id')
  view(@User('sub') userId: string, @Param('id') id: string) {
    return this.diagnostics.view(userId, id);
  }

  @Post(':id/answer')
  answer(@User('sub') userId: string, @Param('id') id: string, @Body() dto: AnswerDto) {
    return this.diagnostics.answer(userId, id, dto.key, dto.text);
  }

  @Post(':id/skip')
  skip(@User('sub') userId: string, @Param('id') id: string, @Body() dto: KeyDto) {
    return this.diagnostics.skip(userId, id, dto.key);
  }

  @Post(':id/goto')
  goTo(@User('sub') userId: string, @Param('id') id: string, @Body() dto: GoToDto) {
    return this.diagnostics.goTo(userId, id, dto.key);
  }

  @Post(':id/language')
  language(@User('sub') userId: string, @Param('id') id: string, @Body() dto: LangDto) {
    return this.diagnostics.setLanguage(userId, id, dto.lang);
  }

  @Post(':id/confirm')
  async confirm(@User('sub') userId: string, @Param('id') id: string) {
    this.analysis.launch(await this.diagnostics.confirm(userId, id));
    return this.diagnostics.view(userId, id);
  }

  @Post(':id/retry')
  async retry(@User('sub') userId: string, @Param('id') id: string) {
    const s = await this.diagnostics.own(userId, id);
    await this.analysis.retry(s.id);
    return this.diagnostics.view(userId, id);
  }

  @Post(':id/reopen')
  reopen(@User('sub') userId: string, @Param('id') id: string) {
    return this.diagnostics.reopen(userId, id);
  }

  @Post(':id/cancel')
  cancel(@User('sub') userId: string, @Param('id') id: string) {
    return this.diagnostics.cancel(userId, id);
  }

  @Put(':id/proposal')
  edit(@User('sub') userId: string, @Param('id') id: string, @Body() dto: ProposalDto) {
    return this.provision.edit(userId, id, dto.proposal);
  }

  @Post(':id/approve')
  approve(@User('sub') userId: string, @Param('id') id: string) {
    return this.provision.approve(userId, id);
  }
}

@ApiTags('Organization')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Roles(UserRole.COMPANY_OWNER, UserRole.MANAGER, UserRole.SUPER_ADMIN)
@Controller('organization/companies/:companyId')
export class OrganizationController {
  constructor(private provision: ProvisionService) {}

  @Get()
  get(@Param('companyId') companyId: string) {
    return this.provision.organization(companyId);
  }

  @Patch('positions/:id')
  update(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id') id: string, @Body() dto: PositionDto) {
    return this.provision.updatePosition(companyId, userId, id, dto);
  }

  @Delete('positions/:id')
  remove(@Param('companyId') companyId: string, @User('sub') userId: string, @Param('id') id: string) {
    return this.provision.removePosition(companyId, userId, id);
  }
}

@Module({
  imports: [AuthModule, AiModule],
  controllers: [ChatController, DiagnosticsController, OrganizationController],
  providers: [ChatService, DiagnosticsService, AnalysisService, ProvisionService],
})
export class JourneyModule {}
