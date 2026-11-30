import { Module } from '@nestjs/common';
import { AiModule } from '../../infrastructure/ai/ai.module';
import { NotificationModule } from '../../infrastructure/notifications/notification.module';
import { AuthModule } from '../auth/auth.module';
import { BosModule } from '../bos/bos.module';
import { StrategyModule } from '../strategy/strategy.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({
  imports: [AuthModule, AiModule, BosModule, DashboardModule, NotificationModule, StrategyModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
