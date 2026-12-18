import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import {
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { AuthService } from '@/auth/auth.service';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('ensure')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseGuards(AccessTokenGuard, RateLimitGuard)
  ensure(@Req() request: AuthenticatedRequest) {
    return this.authService.ensureUser(
      request.auth.sub,
      request.auth.accessToken,
      request.id,
    );
  }

  @Get('me')
  @UseGuards(AccessTokenGuard, RateLimitGuard)
  getMe(@Req() request: AuthenticatedRequest) {
    return this.authService.getCurrentUser(request.auth.sub);
  }
}
