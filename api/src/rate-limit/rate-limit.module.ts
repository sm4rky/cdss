import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import { RateLimitStorage } from '@/rate-limit/rate-limit.storage';
@Global()
@Module({
  imports: [ConfigModule],
  providers: [RateLimitGuard, RateLimitStorage],
  exports: [RateLimitGuard, RateLimitStorage],
})
export class RateLimitModule {}
