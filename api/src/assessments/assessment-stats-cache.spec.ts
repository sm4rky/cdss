import { ConfigService } from '@nestjs/config';
import { CacheService } from '@/cache/cache.service';
import { assessmentStatsKey } from '@/cache/cache.keys';
import { AssessmentsService } from '@/assessments/assessments.service';
import { PrismaService } from '@/prisma/prisma.service';

describe('Assessment statistics caching', () => {
  let cache: CacheService;
  let service: AssessmentsService;
  const query = { from: '2026-01-01', to: '2026-01-03' };
  const database = { $queryRaw: jest.fn() };
  const backend = { get: jest.fn(), set: jest.fn(), del: jest.fn() };
  beforeEach(() => {
    jest.resetAllMocks();
    cache = new CacheService(new ConfigService({ REDIS_ENABLED: 'false' }));
    Object.assign(cache, { cache: backend });
    service = new AssessmentsService(
      database as unknown as PrismaService,
      cache,
    );
    database.$queryRaw.mockResolvedValue([
      { date: '2026-01-01', submitted: 2n, withFeedback: 1n },
    ]);
  });
  it('caches the final response, preserves zero filling and forwards TTL', async () => {
    const response = await service.stats(query);
    expect(response).toEqual({
      totalSubmitted: 2,
      totalWithFeedback: 1,
      days: [
        { date: '2026-01-01', submitted: 2, withFeedback: 1 },
        { date: '2026-01-02', submitted: 0, withFeedback: 0 },
        { date: '2026-01-03', submitted: 0, withFeedback: 0 },
      ],
    });
    expect(backend.set).toHaveBeenCalledWith(
      assessmentStatsKey(query),
      response,
      60000,
    );
    backend.get.mockResolvedValue(response);
    expect(await service.stats(query)).toEqual(response);
    expect(database.$queryRaw).toHaveBeenCalledTimes(1);
    expect(backend.del).not.toHaveBeenCalled();
  });
  it('caches valid empty statistics', async () => {
    database.$queryRaw.mockResolvedValue([]);
    const response = await service.stats({});
    expect(response).toEqual({
      totalSubmitted: 0,
      totalWithFeedback: 0,
      days: [],
    });
    expect(backend.set).toHaveBeenCalledWith(
      assessmentStatsKey({}),
      response,
      60000,
    );
  });
  it('falls back on read and write errors and queries only once', async () => {
    backend.get.mockRejectedValue(new Error('redis'));
    backend.set.mockRejectedValue(new Error('redis'));
    expect((await service.stats(query)).totalSubmitted).toBe(2);
    expect(database.$queryRaw).toHaveBeenCalledTimes(1);
  });
  it('works when disabled', async () => {
    cache = new CacheService(new ConfigService({ REDIS_ENABLED: 'false' }));
    service = new AssessmentsService(
      database as unknown as PrismaService,
      cache,
    );
    await service.stats(query);
    expect(backend.get).not.toHaveBeenCalled();
    expect(database.$queryRaw).toHaveBeenCalledTimes(1);
  });
  it('propagates database errors without writing', async () => {
    const error = new Error('database');
    database.$queryRaw.mockRejectedValue(error);
    await expect(service.stats(query)).rejects.toBe(error);
    expect(backend.set).not.toHaveBeenCalled();
  });
  it.each([{ from: '2026-02-30' }, { from: '2026-02-02', to: '2026-01-01' }])(
    'validates dates before accessing cache',
    async (filters) => {
      await expect(service.stats(filters)).rejects.toThrow();
      expect(backend.get).not.toHaveBeenCalled();
      expect(database.$queryRaw).not.toHaveBeenCalled();
    },
  );
  it('refreshes on expiry', async () => {
    let entry: unknown;
    let expires = 0;
    let now = 0;
    backend.get.mockImplementation(() =>
      Promise.resolve(now < expires ? entry : undefined),
    );
    backend.set.mockImplementation(
      (_key: string, value: unknown, ttl: number) => {
        entry = value;
        expires = now + ttl;
        return Promise.resolve();
      },
    );
    await service.stats(query);
    now = 59999;
    await service.stats(query);
    expect(database.$queryRaw).toHaveBeenCalledTimes(1);
    now = 60000;
    database.$queryRaw.mockResolvedValue([]);
    await service.stats(query);
    expect(database.$queryRaw).toHaveBeenCalledTimes(2);
  });
});

describe('Statistics keys', () => {
  it('normalizes omitted values and UUID case with stable property order', () => {
    expect(assessmentStatsKey({})).toBe(
      assessmentStatsKey({ from: undefined }),
    );
    expect(
      assessmentStatsKey({ calculatorId: 'ABC', from: '2026-01-01' }),
    ).toBe(assessmentStatsKey({ from: '2026-01-01', calculatorId: 'abc' }));
  });
  it.each([
    'calculatorId',
    'calculatorVersionId',
    'modelVersionId',
    'from',
    'to',
  ])('includes %s', (field) => {
    expect(assessmentStatsKey({ [field]: 'a' })).not.toBe(
      assessmentStatsKey({ [field]: 'b' }),
    );
    expect(assessmentStatsKey({ [field]: 'a' })).not.toBe(
      assessmentStatsKey({}),
    );
  });
});
