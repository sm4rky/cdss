import { ConfigService } from '@nestjs/config';
import { CacheService } from '@/cache/cache.service';

describe('CacheService', () => {
  let service: CacheService;
  const backend = { get: jest.fn(), set: jest.fn(), del: jest.fn() };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new CacheService(new ConfigService({ REDIS_ENABLED: 'false' }));
  });

  it('bypasses disabled caching', async () => {
    expect(await service.get('key')).toBeUndefined();
    await service.set('key', 1, 100);
    await service.delete('key');
    expect(await service.getOrSet('key', () => Promise.resolve(2), 100)).toBe(
      2,
    );
  });

  function enableMock() {
    Object.assign(service, { cache: backend });
  }

  it.each([false, 0, [], ''])('returns cached %p', async (value) => {
    enableMock();
    backend.get.mockResolvedValue(value);
    const loader = jest.fn();
    expect(await service.getOrSet('key', loader, 100)).toEqual(value);
    expect(loader).not.toHaveBeenCalled();
  });

  it('loads misses and forwards TTL in milliseconds', async () => {
    enableMock();
    expect(await service.getOrSet('key', () => Promise.resolve(42), 123)).toBe(
      42,
    );
    expect(backend.set).toHaveBeenCalledWith('key', 42, 123);
    await service.delete('key');
    expect(backend.del).toHaveBeenCalledWith('key');
  });

  it('fails open for reads, writes and deletion', async () => {
    enableMock();
    backend.get.mockRejectedValue(new Error('read'));
    backend.set.mockRejectedValue(new Error('write'));
    backend.del.mockRejectedValue(new Error('delete'));
    const loader = jest.fn().mockResolvedValue(42);
    expect(await service.getOrSet('key', loader, 100)).toBe(42);
    expect(loader).toHaveBeenCalledTimes(1);
    await expect(service.delete('key')).resolves.toBeUndefined();
  });

  it('propagates the original loader error', async () => {
    enableMock();
    const error = new Error('database');
    await expect(
      service.getOrSet('key', () => Promise.reject(error), 100),
    ).rejects.toBe(error);
    expect(backend.set).not.toHaveBeenCalled();
  });

  it.each([0, -1, NaN, Infinity])('rejects invalid TTL %p', async (ttl) => {
    await expect(service.set('key', 1, ttl)).rejects.toThrow('TTL');
  });

  it.each(['', 'https://localhost', 'redis://localhost/no'])(
    'rejects invalid URL %p',
    (url) => {
      expect(
        () =>
          new CacheService(
            new ConfigService({ REDIS_ENABLED: 'true', REDIS_URL: url }),
          ),
      ).toThrow('REDIS_URL');
    },
  );
});
