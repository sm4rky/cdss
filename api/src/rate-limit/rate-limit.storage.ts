import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import Redis from 'ioredis';
import {
  RATE_LIMIT_WINDOW_MS,
  type RateLimitPolicy,
} from '@/rate-limit/rate-limit.constants';

@Injectable()
export class RateLimitStorage implements OnModuleDestroy {
  readonly enabled: boolean;
  private readonly logger = new Logger(RateLimitStorage.name);
  private readonly client?: Redis;
  private readonly storage?: ThrottlerStorageRedisService;
  private readonly lastWarnings = new Map<string, number>();
  private connected = false;
  private unavailable = true;
  constructor(config: ConfigService) {
    this.enabled = config.get<string>('RATE_LIMIT_ENABLED', 'false') === 'true';
    if (!this.enabled) {
      this.logger.log('Rate limiting disabled');
      return;
    }
    const url = config.get<string>('RATE_LIMIT_REDIS_URL');
    try {
      const parsed = new URL(url ?? '');
      if (
        !['redis:', 'rediss:'].includes(parsed.protocol) ||
        !parsed.hostname ||
        parsed.hash ||
        parsed.search ||
        (parsed.pathname && !/^\/\d+$/.test(parsed.pathname))
      )
        throw new Error();
    } catch {
      throw new Error(
        'RATE_LIMIT_REDIS_URL must be a valid redis:// or rediss:// URL',
      );
    }
    this.client = new Redis(url!, {
      lazyConnect: true,
      connectTimeout: 1000,
      commandTimeout: 1000,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      retryStrategy: () => 2000,
    });
    this.client.on('error', (error: Error) =>
      this.warning(
        error.message.startsWith('OOM')
          ? 'Rate-limit Redis memory exhausted'
          : 'Rate-limit Redis unavailable',
      ),
    );
    this.client.on('close', () => {
      if (!this.unavailable)
        this.logger.warn('Rate-limit Redis connection lost');
      this.unavailable = true;
    });
    this.client.on('ready', () => {
      this.logger.log(
        this.connected
          ? 'Rate-limit Redis connection restored'
          : 'Rate-limit Redis connection established',
      );
      this.connected = true;
      this.unavailable = false;
    });
    this.storage = new ThrottlerStorageRedisService(this.client);
    this.logger.log('Redis-backed rate limiting enabled');
    void this.client
      .connect()
      .catch(() => this.warning('Rate-limit Redis unavailable'));
  }
  isAvailable(): boolean {
    return !this.unavailable;
  }

  warning(message: string): void {
    if (Date.now() - (this.lastWarnings.get(message) ?? 0) >= 30000) {
      this.logger.warn(message);
      this.lastWarnings.set(message, Date.now());
    }
  }
  increment(key: string, policy: RateLimitPolicy) {
    if (!this.storage) throw new Error('Rate-limit storage disabled');
    return this.storage.increment(
      key,
      RATE_LIMIT_WINDOW_MS,
      policy.limit,
      RATE_LIMIT_WINDOW_MS,
      policy.name,
    );
  }
  onModuleDestroy(): void {
    this.client?.disconnect();
  }
}
