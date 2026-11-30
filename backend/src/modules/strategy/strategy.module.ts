import { Module } from '@nestjs/common';
import { AiModule } from '../../infrastructure/ai/ai.module';
import { NotificationModule } from '../../infrastructure/notifications/notification.module';
import { AuthModule } from '../auth/auth.module';
import { BosModule } from '../bos/bos.module';
import { CompanyMemberGuard, StrategyController } from './strategy.controller';
import { StrategyService } from './strategy.service';

@Module({
  imports: [AuthModule, AiModule, BosModule, NotificationModule],
  controllers: [StrategyController],
  providers: [StrategyService, CompanyMemberGuard],
  exports: [StrategyService],
})
export class StrategyModule {}
