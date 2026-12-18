import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';
import { NotificationsService } from '@/push/notifications.service';
import { PaginationDto } from '@/calculators/pagination.dto';

@Controller('notifications')
@UseGuards(AccessTokenGuard, RateLimitGuard)
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: AuthenticatedRequest, @Query() query: PaginationDto) {
    return this.service.list(req.auth.sub, query);
  }

  @Post(':id/read')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  markRead(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.markRead(req.auth.sub, id);
  }
}
