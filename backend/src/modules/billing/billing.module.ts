import { Body, Controller, Get, Global, Headers, HttpCode, Module, Param, Post, type RawBodyRequest, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlanCode, UserRole } from '@prisma/client';
import { IsEnum } from 'class-validator';
import type { Request } from 'express';
import { Public, Roles } from '../../common/decorators/auth.decorators';
import { User } from '../../common/decorators/user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { BillingService } from './billing.service';

class OrderDto {
  @IsEnum(PlanCode)
  plan: PlanCode;
}

@ApiTags('Billing')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('billing')
export class BillingController {
  constructor(private billing: BillingService) {}

  @Get('plans')
  plans(@User('sub') userId: string) {
    return this.billing.plans(userId);
  }

  @Post('orders')
  @Roles(UserRole.COMPANY_OWNER)
  create(@User('sub') userId: string, @Body() dto: OrderDto) {
    return this.billing.createOrder(userId, dto.plan);
  }

  @Get('orders/:id')
  order(@User('sub') userId: string, @Param('id') id: string) {
    return this.billing.order(userId, id);
  }

  @Public()
  @Post('webhook')
  @HttpCode(200)
  webhook(@Req() req: RawBodyRequest<Request>, @Headers('x-signature') signature?: string) {
    return this.billing.confirm(req.rawBody, signature);
  }
}

@Global()
@Module({
  controllers: [BillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
