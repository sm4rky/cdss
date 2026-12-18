import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';
import { PushEndpointDto, RegisterPushSubscriptionDto } from '@/push/push.dto';
import { PushSubscriptionsService } from '@/push/push-subscriptions.service';

@Controller('push')
@UseGuards(AccessTokenGuard, RateLimitGuard)
export class PushController {
  constructor(private readonly service: PushSubscriptionsService) {}

  @Get('config')
  @Header('Cache-Control', 'no-store')
  config(@Req() req: AuthenticatedRequest) {
    return this.service.config(req.auth.sub);
  }

  @Post('subscriptions')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  register(
    @Req() req: AuthenticatedRequest,
    @Body() body: RegisterPushSubscriptionDto,
  ) {
    return this.service.register(req.auth.sub, body);
  }

  @Delete('subscriptions')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  unregister(@Req() req: AuthenticatedRequest, @Body() body: PushEndpointDto) {
    return this.service.unregister(req.auth.sub, body.endpoint);
  }
}
