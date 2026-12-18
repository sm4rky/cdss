import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { ClinicianGuard } from '@/auth/clinician.guard';
import { Module } from '@nestjs/common';
import { CognitoService } from '@/auth/cognito.service';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { AuthController } from '@/auth/auth.controller';
import { PrismaModule } from '@/prisma/prisma.module';
import { AuthService } from '@/auth/auth.service';

@Module({
  imports: [RateLimitModule, PrismaModule],
  exports: [AccessTokenGuard, ClinicianGuard, CognitoService],
  controllers: [AuthController],
  providers: [AuthService, CognitoService, AccessTokenGuard, ClinicianGuard],
})
export class AuthModule {}
