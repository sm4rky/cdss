jest.mock('@/cache/cache.service', () => ({ CacheService: class {} }));
jest.mock('@/rabbitmq/rabbitmq.service', () => ({ RabbitmqService: class {} }));
import { ConfigService } from '@nestjs/config';
import { HealthController } from './health.module';
import { DatabaseReadiness } from './database-readiness';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';
import { CacheService } from '@/cache/cache.service';
import { RateLimitStorage } from '@/rate-limit/rate-limit.storage';
function setup(
  query = jest.fn().mockResolvedValue([{ value: 1 }]),
  enabled = false,
) {
  const unavailable = { isAvailable: () => false };
  const controller = new HealthController(
    { check: query } as unknown as DatabaseReadiness,
    new ConfigService(
      enabled
        ? {
            RABBITMQ_ENABLED: 'true',
            REDIS_ENABLED: 'true',
            RATE_LIMIT_ENABLED: 'true',
          }
        : {},
    ),
    unavailable as RabbitmqService,
    unavailable as CacheService,
    unavailable as RateLimitStorage,
  );
  return { controller, query };
}
describe('health', () => {
  it('liveness never touches dependencies', () => {
    const { controller, query } = setup();
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
  });
  it('ignores disabled dependencies', async () => {
    expect(await setup().controller.ready()).toEqual({
      status: 'ok',
      optional: {
        rabbitmq: 'disabled',
        cache: 'disabled',
        rateLimit: 'disabled',
      },
    });
  });
  it('reports optional degradation with success', async () => {
    expect((await setup(undefined, true).controller.ready()).status).toBe(
      'degraded',
    );
  });
  it('sanitizes database failures', async () => {
    const { controller } = setup(
      jest.fn().mockRejectedValue(new Error('private-sentinel')),
    );
    await expect(controller.ready()).rejects.toMatchObject({
      status: 503,
      response: { status: 'unavailable' },
    });
  });
  it('bounds a stalled dependency', async () => {
    jest.useFakeTimers();
    try {
      const { controller, query } = setup(jest.fn(() => new Promise(() => {})));
      const results = Promise.allSettled([
        controller.ready(),
        controller.ready(),
      ]);
      await jest.advanceTimersByTimeAsync(2000);
      expect(
        (await results).every((result) => result.status === 'rejected'),
      ).toBe(true);
      expect(query).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
