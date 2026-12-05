import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import configuration from './config/configuration';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { CompanyModule } from './modules/company/company.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AiModule } from './infrastructure/ai/ai.module';
import { NotificationModule } from './infrastructure/notifications/notification.module';
import { WebSocketModule } from './infrastructure/websocket/websocket.module';
import { DirectiveModule } from './modules/directives/directive.module';
import { WorkModule } from './modules/work/work.module';
import { CeoModule } from './modules/ceo/ceo.module';
import { AssistantModule } from './modules/assistant/assistant.module';
import { StrategyModule } from './modules/strategy/strategy.module';
import { BosModule } from './modules/bos/bos.module';
import { BillingModule } from './modules/billing/billing.module';
import { JourneyModule } from './modules/journey/journey.module';
import { TenantGuard } from './common/guards/tenant.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { HealthController } from './health.controller';
import { OrgModule } from './modules/org/org.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    CompanyModule,
    DashboardModule,
    AiModule,
    NotificationModule,
    WebSocketModule,
    DirectiveModule,
    WorkModule,
    CeoModule,
    BosModule,
    AssistantModule,
    StrategyModule,
    BillingModule,
    JourneyModule,
    OrgModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantGuard,
    },
  ],
})
export class AppModule {}
