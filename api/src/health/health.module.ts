import { ConfigService } from '@nestjs/config';
import { RabbitmqModule } from '@/rabbitmq/rabbitmq.module';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';
import { ApplicationCacheModule } from '@/cache/cache.module';
import { CacheService } from '@/cache/cache.service';
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { RateLimitStorage } from '@/rate-limit/rate-limit.storage';
import {
  Controller,
  Get,
  Module,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseReadiness } from './database-readiness';

@Controller('health')
export class HealthController {
  constructor(
    private readonly database: DatabaseReadiness,
    private readonly config: ConfigService,
    private readonly rabbit: RabbitmqService,
    private readonly cache: CacheService,
    private readonly rateLimit: RateLimitStorage,
  ) {}
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  private state(flag: string, available: boolean) {
    return this.config.get<string>(flag, 'false') !== 'true'
      ? 'disabled'
      : available
        ? 'ok'
        : 'unavailable';
  }

  @Get('ready')
  async ready() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const available = await Promise.race([
        this.database.check().catch(() => false),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), 2000);
        }),
      ]);
      if (!available)
        throw new ServiceUnavailableException({ status: 'unavailable' });
      const optional = {
        rabbitmq: this.state('RABBITMQ_ENABLED', this.rabbit.isAvailable()),
        cache: this.state('REDIS_ENABLED', this.cache.isAvailable()),
        rateLimit: this.state(
          'RATE_LIMIT_ENABLED',
          this.rateLimit.isAvailable(),
        ),
      };
      return {
        status: Object.values(optional).includes('unavailable')
          ? 'degraded'
          : 'ok',
        optional,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

@Module({
  imports: [RabbitmqModule, ApplicationCacheModule, RateLimitModule],
  controllers: [HealthController],
  providers: [DatabaseReadiness],
})
export class HealthModule {}
