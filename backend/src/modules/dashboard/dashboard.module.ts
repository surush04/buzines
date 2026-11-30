import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { HomeService } from './home.service';
import { AiModule } from '../../infrastructure/ai/ai.module';
import { OverviewService } from './overview.service';
import { BosModule } from '../bos/bos.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule, BosModule, AiModule],
  controllers: [DashboardController],
  providers: [DashboardService, OverviewService, HomeService],
  exports: [OverviewService],
})
export class DashboardModule {}
