import { AssessmentsService } from '@/assessments/assessments.service';
import { PrismaService } from '@/prisma/prisma.service';
import { CacheService } from '@/cache/cache.service';
import { assessmentFormKey } from '@/cache/cache.keys';

describe('Assessment form cache', () => {
  const questions = [
    { id: 'q', prompt: 'Prompt', type: 'YES_NO', position: 1, options: [] },
  ];
  let service: AssessmentsService;
  let calculator: {
    id: string;
    name: string;
    publicModelVersionId: string | null;
  };
  let model: {
    id: string;
    status: string;
    calculatorVersionId: string;
    calculatorVersion: { status: string };
  };
  const tx = {
    $queryRaw: jest.fn(),
    calculator: { findUnique: jest.fn() },
    modelVersion: { findFirst: jest.fn() },
    question: { findMany: jest.fn() },
  };
  const entries = new Map<string, unknown>();
  const cache = {
    getOrSet: jest.fn(
      async (key: string, loader: () => Promise<unknown>, ttl: number) => {
        expect(ttl).toBe(300000);
        if (entries.has(key)) return entries.get(key);
        const value = await loader();
        entries.set(key, value);
        return value;
      },
    ),
  };
  beforeEach(() => {
    jest.clearAllMocks();
    entries.clear();
    calculator = { id: 'c', name: 'Current', publicModelVersionId: 'm' };
    model = {
      id: 'm',
      status: 'READY',
      calculatorVersionId: 'v',
      calculatorVersion: { status: 'READY' },
    };
    tx.calculator.findUnique.mockImplementation(() =>
      Promise.resolve(calculator),
    );
    tx.modelVersion.findFirst.mockImplementation(() => Promise.resolve(model));
    tx.question.findMany.mockResolvedValue(questions);
    const prisma = {
      $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    };
    service = new AssessmentsService(
      prisma as unknown as PrismaService,
      cache as unknown as CacheService,
    );
  });
  it('resolves publication every time and avoids question queries on hits', async () => {
    await service.form('c');
    calculator.name = 'Renamed';
    expect(await service.form('c')).toEqual({
      calculatorId: 'c',
      calculatorName: 'Renamed',
      calculatorVersionId: 'v',
      modelVersionId: 'm',
      questions,
    });
    expect(tx.question.findMany).toHaveBeenCalledTimes(1);
    expect(tx.calculator.findUnique).toHaveBeenCalledTimes(2);
    expect(tx.modelVersion.findFirst).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
  });
  it('rejects unpublication even with cached content', async () => {
    await service.form('c');
    calculator.publicModelVersionId = null;
    await expect(service.form('c')).rejects.toThrow('No public model');
    expect(cache.getOrSet).toHaveBeenCalledTimes(1);
  });
  it.each(['model', 'questionnaire'])(
    'rejects non-READY %s before cache lookup',
    async (kind) => {
      if (kind === 'model') model.status = 'DRAFT';
      else model.calculatorVersion.status = 'DRAFT';
      await expect(service.form('c')).rejects.toThrow('READY');
      expect(cache.getOrSet).not.toHaveBeenCalled();
    },
  );
  it('uses different keys for model, questionnaire and calculator versions', async () => {
    await service.form('c');
    model.id = 'm2';
    calculator.publicModelVersionId = 'm2';
    await service.form('c');
    model.calculatorVersionId = 'v2';
    await service.form('c');
    await service.form('c2');
    expect(tx.question.findMany).toHaveBeenCalledTimes(4);
    expect(entries.has(assessmentFormKey('c', 'v', 'm'))).toBe(true);
    expect(new Set(cache.getOrSet.mock.calls.map((call) => call[0])).size).toBe(
      4,
    );
  });
  it('propagates database errors without caching them', async () => {
    const error = new Error('database');
    tx.question.findMany.mockRejectedValueOnce(error);
    await expect(service.form('c')).rejects.toBe(error);
    expect(entries.size).toBe(0);
  });
});
