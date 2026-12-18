import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import { RateLimitStorage } from '@/rate-limit/rate-limit.storage';
import { trustedProxy } from '@/rate-limit/trusted-proxy';
import { rateLimitPolicy } from '@/rate-limit/rate-limit.constants';
import { ConfigService } from '@nestjs/config';

describe('RateLimitGuard', () => {
  const storage = {
    enabled: true,
    increment: jest.fn<
      ReturnType<RateLimitStorage['increment']>,
      Parameters<RateLimitStorage['increment']>
    >(),
    warning: jest.fn(),
  };
  const headers = { header: jest.fn() };
  let guard: RateLimitGuard;
  function context(
    controller = 'AssessmentExecutionController',
    handler = 'submit',
    ip = '127.0.0.1',
    sub?: string,
  ) {
    return {
      getClass: () => ({ name: controller }),
      getHandler: () => ({ name: handler }),
      switchToHttp: () => ({
        getRequest: () => ({
          ip,
          auth: sub ? { sub } : undefined,
          headers: { 'x-forwarded-for': 'forged', 'x-user-id': 'forged' },
          url: '/anything?query=changed',
        }),
        getResponse: () => headers,
      }),
    } as unknown as ExecutionContext;
  }
  beforeEach(() => {
    jest.clearAllMocks();
    storage.enabled = true;
    storage.increment.mockResolvedValue({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    guard = new RateLimitGuard(storage as unknown as RateLimitStorage);
  });
  it('allows below-limit requests and returns headers', async () => {
    expect(await guard.canActivate(context())).toBe(true);
    expect(headers.header).toHaveBeenCalledWith('X-RateLimit-Limit', 10);
  });
  it('returns 429 with Retry-After and remaining zero', async () => {
    storage.increment.mockResolvedValue({
      totalHits: 11,
      timeToExpire: 30,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
    await expect(guard.canActivate(context())).rejects.toMatchObject({
      status: 429,
    });
    expect(headers.header).toHaveBeenCalledWith('Retry-After', 60);
    expect(headers.header).toHaveBeenCalledWith('X-RateLimit-Remaining', 0);
  });
  it('bypasses storage when disabled or excluded', async () => {
    storage.enabled = false;
    await guard.canActivate(context());
    storage.enabled = true;
    await guard.canActivate(context('InternalTrainingController'));
    await guard.canActivate(context('TrainingEventsController'));
    expect(storage.increment).not.toHaveBeenCalled();
  });
  it('uses IP for public assessment even after signing in', async () => {
    await guard.canActivate(context());
    const first = storage.increment.mock.calls[0][0];
    await guard.canActivate(
      context(undefined, undefined, undefined, 'signed-in'),
    );
    expect(storage.increment.mock.calls[1][0]).toBe(first);
    await guard.canActivate(context(undefined, undefined, '127.0.0.2'));
    expect(storage.increment.mock.calls[2][0]).not.toBe(first);
  });
  it('uses verified user identity and isolates policies', async () => {
    await guard.canActivate(
      context('TrainingController', 'preview', '127.0.0.1', 'user1'),
    );
    await guard.canActivate(
      context('TrainingController', 'preview', '127.0.0.2', 'user1'),
    );
    await guard.canActivate(
      context('TrainingController', 'preview', '127.0.0.1', 'user2'),
    );
    await guard.canActivate(
      context('TrainingController', 'create', '127.0.0.1', 'user1'),
    );
    const keys = storage.increment.mock.calls.map((call) => call[0]);
    expect(keys[0]).toBe(keys[1]);
    expect(new Set(keys).size).toBe(3);
    await expect(
      guard.canActivate(context('TrainingController', 'create')),
    ).rejects.toMatchObject({ status: 401 });
  });
  it('fails open for clinical workflows and closed with 503 for training creation', async () => {
    storage.increment.mockRejectedValue(new Error('OOM storage unavailable'));
    expect(await guard.canActivate(context())).toBe(true);
    await expect(
      guard.canActivate(
        context('TrainingController', 'create', undefined, 'user'),
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
describe('Rate-limit configuration', () => {
  it('uses bounded centralized overrides', () => {
    expect(rateLimitPolicy('TrainingController.create')).toMatchObject({
      limit: 5,
      failClosed: true,
    });
    expect(rateLimitPolicy('AssessmentsController.stats').limit).toBe(60);
    expect(rateLimitPolicy('AuthController.getMe').limit).toBe(120);
  });
  it('defaults to trusting no proxies and validates explicit ranges', () => {
    expect(trustedProxy()).toBe(false);
    expect(trustedProxy('127.0.0.1,10.0.1.0/24')).toEqual([
      '127.0.0.1',
      '10.0.1.0/24',
    ]);
    for (const value of ['true', '*', '0.0.0.0/0', '::/0', '10.0.0.0/33'])
      expect(() => trustedProxy(value)).toThrow();
  });
  it('validates enabled configuration without leaking URLs', () => {
    expect(
      () =>
        new RateLimitStorage(new ConfigService({ RATE_LIMIT_ENABLED: 'true' })),
    ).toThrow('RATE_LIMIT_REDIS_URL');
    expect(
      () =>
        new RateLimitStorage(
          new ConfigService({
            RATE_LIMIT_ENABLED: 'true',
            RATE_LIMIT_REDIS_URL: 'https://secret@example.com',
          }),
        ),
    ).toThrow('RATE_LIMIT_REDIS_URL');
  });
});
