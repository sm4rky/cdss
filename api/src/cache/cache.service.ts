import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import KeyvRedis, { createKeyv } from '@keyv/redis';
import { Cache, createCache } from 'cache-manager';

@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly cache?: Cache;
  private readonly redis?: KeyvRedis<unknown>;
  private lastWarning = 0;
  private connected = false;
  private failures = 0;

  constructor(config: ConfigService) {
    if (config.get<string>('REDIS_ENABLED', 'false') !== 'true') {
      this.logger.log('Redis integration disabled');
      return;
    }
    const url = config.get<string>('REDIS_URL');
    try {
      const parsed = new URL(url ?? '');
      if (
        !['redis:', 'rediss:'].includes(parsed.protocol) ||
        !parsed.hostname ||
        (parsed.pathname !== '' && !/^\/\d+$/.test(parsed.pathname)) ||
        parsed.hash
      ) {
        throw new Error();
      }
    } catch {
      throw new Error('REDIS_URL must be a valid redis:// or rediss:// URL');
    }
    const keyv = createKeyv(
      {
        url,
        disableOfflineQueue: true,
        commandsQueueMaxLength: 100,
        pingInterval: 500,
        commandOptions: { timeout: 1000 },
        socket: {
          connectTimeout: 1000,
          socketTimeout: 1000,
          reconnectStrategy: () => 2000,
        },
      },
      { namespace: 'cdss', connectionTimeout: 1500, throwOnErrors: true },
    );
    this.redis = keyv.store as KeyvRedis<unknown>;
    keyv.on('error', () => this.warn());
    this.redis.on('error', () => this.warn());
    this.redis.client.on('ready', () => {
      this.logger.log(
        this.connected
          ? 'Redis connection restored'
          : 'Redis connection established',
      );
      this.connected = true;
    });
    this.redis.client.on('reconnecting', () => this.warn());
    this.cache = createCache({ stores: [keyv] });
    void this.redis.getClient().catch(() => this.warn());
  }

  isAvailable(): boolean {
    const client = this.redis?.client;
    return (
      this.connected &&
      !!client &&
      ('isReady' in client ? client.isReady === true : client.isOpen)
    );
  }

  private warn(): void {
    this.connected = false;
    this.failures++;
    if (Date.now() - this.lastWarning >= 30000) {
      this.logger.warn(
        'Redis connection unavailable or cache operation failed',
      );
      this.lastWarning = Date.now();
    }
  }

  async get<T>(key: string): Promise<T | undefined> {
    try {
      // cache-manager emits read errors but resolves undefined; do not treat that as success.
      const failures = this.failures;
      const result = await this.cache?.get<T>(key);
      if (this.cache && failures === this.failures) this.connected = true;
      return result;
    } catch {
      this.warn();
      return undefined;
    }
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
      throw new Error('Cache TTL must be a positive number of milliseconds');
    }
    try {
      await this.cache?.set(key, value, ttlMs);
      if (this.cache) this.connected = true;
    } catch {
      this.warn();
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.cache?.del(key);
      if (this.cache) this.connected = true;
    } catch {
      this.warn();
    }
  }

  async getOrSet<T>(
    key: string,
    loader: () => Promise<T>,
    ttlMs: number,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== undefined) return cached;
    const value = await loader();
    await this.set(key, value, ttlMs);
    return value;
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis?.disconnect(true);
  }
}
