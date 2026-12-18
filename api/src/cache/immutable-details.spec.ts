jest.mock('@/training/training-dispatcher', () => ({
  TrainingDispatcher: class {},
}));
import { CalculatorManagementService } from '@/calculators/calculator-management.service';
import { TrainingService } from '@/training/training.service';
import { CacheService } from '@/cache/cache.service';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/prisma/prisma.service';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';
import { NotificationsService } from '@/push/notifications.service';
import {
  questionnaireVersionDetailsKey,
  modelVersionDetailsKey,
  trainingRunResultKey,
} from '@/cache/cache.keys';

describe('Immutable detail caching', () => {
  const cache = new CacheService(new ConfigService({ REDIS_ENABLED: 'false' }));
  const backend = { get: jest.fn(), set: jest.fn() };
  const tx = {
    calculatorVersion: { findFirst: jest.fn(), findFirstOrThrow: jest.fn() },
    modelVersion: { findFirst: jest.fn() },
    assessment: { count: jest.fn() },
    trainingRun: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
  };
  const prisma = {
    ...tx,
    $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
  } as unknown as PrismaService;
  let service: CalculatorManagementService;
  beforeEach(() => {
    jest.resetAllMocks();
    Object.assign(cache, { cache: backend });
    tx.assessment.count.mockResolvedValue(0);
    service = new CalculatorManagementService(prisma, cache);
  });
  it('caches READY questionnaire content and keeps model lists and counts current', async () => {
    const content = { questions: [], decisionOptions: [] };
    tx.calculatorVersion.findFirst.mockResolvedValue({
      id: 'v',
      status: 'READY',
      modelVersions: [],
    });
    tx.calculatorVersion.findFirstOrThrow.mockResolvedValue(content);
    await service.getVersion('c', 'v');
    expect(backend.set).toHaveBeenCalledWith(
      questionnaireVersionDetailsKey('c', 'v'),
      content,
      1800000,
    );
    backend.get.mockResolvedValue(content);
    tx.calculatorVersion.findFirst.mockResolvedValue({
      id: 'v',
      status: 'READY',
      modelVersions: [{ id: 'new' }],
    });
    tx.assessment.count.mockResolvedValue(3);
    expect(await service.getVersion('c', 'v')).toMatchObject({
      modelVersions: [{ id: 'new' }],
      assessmentSummary: { totalSubmitted: 3 },
    });
    expect(tx.calculatorVersion.findFirstOrThrow).toHaveBeenCalledTimes(1);
  });
  it('bypasses cache for draft questionnaires and rejects missing versions before Redis', async () => {
    tx.calculatorVersion.findFirst.mockResolvedValue({
      status: 'DRAFT',
      modelVersions: [],
    });
    tx.calculatorVersion.findFirstOrThrow.mockResolvedValue({
      questions: [],
      decisionOptions: [],
    });
    await service.getVersion('c', 'v');
    expect(backend.get).not.toHaveBeenCalled();
    tx.calculatorVersion.findFirst.mockResolvedValue(null);
    await expect(service.getVersion('wrong', 'v')).rejects.toThrow('not found');
    expect(backend.get).not.toHaveBeenCalled();
  });
  it('caches normalized READY model rules while reading metadata and counts', async () => {
    const metadata = { id: 'm', status: 'READY' };
    tx.modelVersion.findFirst
      .mockResolvedValueOnce(metadata)
      .mockResolvedValueOnce({
        ...metadata,
        questionScoringRules: [],
        decisionScoringRules: [],
      });
    const first = await service.getModel('c', 'v', 'm');
    expect(backend.set).toHaveBeenCalledWith(
      modelVersionDetailsKey('c', 'v', 'm'),
      { questionRules: [], decisionRules: [] },
      1800000,
    );
    backend.get.mockResolvedValue({ questionRules: [], decisionRules: [] });
    tx.modelVersion.findFirst.mockResolvedValue(metadata);
    expect(await service.getModel('c', 'v', 'm')).toEqual(first);
    expect(tx.modelVersion.findFirst).toHaveBeenCalledTimes(3);
  });
  it('rejects inaccessible models before Redis', async () => {
    tx.modelVersion.findFirst.mockResolvedValue(null);
    await expect(service.getModel('wrong', 'v', 'm')).rejects.toThrow(
      'not found',
    );
    expect(backend.get).not.toHaveBeenCalled();
  });
  function training() {
    return new TrainingService(
      prisma,
      new ConfigService(),
      {} as TrainingDispatcher,
      {} as TrainingEventsService,
      {} as NotificationsService,
      cache,
    );
  }
  it('caches successful output and keeps associated model metadata current', async () => {
    const output = { proposedFormula: {}, report: {} };
    tx.trainingRun.findUnique.mockResolvedValue({
      id: 'r',
      status: 'SUCCEEDED',
      resultModel: null,
    });
    tx.trainingRun.findUniqueOrThrow.mockResolvedValue(output);
    await training().detail('r');
    expect(backend.set).toHaveBeenCalledWith(
      trainingRunResultKey('r'),
      output,
      1800000,
    );
    backend.get.mockResolvedValue(output);
    tx.trainingRun.findUnique.mockResolvedValue({
      id: 'r',
      status: 'SUCCEEDED',
      resultModel: { id: 'new', status: 'DRAFT' },
    });
    expect(await training().detail('r')).toMatchObject({
      resultModel: { id: 'new' },
    });
    expect(tx.trainingRun.findUniqueOrThrow).toHaveBeenCalledTimes(1);
  });
  it.each(['QUEUED', 'RUNNING', 'FAILED', 'CANCELLED'])(
    'bypasses %s training results',
    async (status) => {
      tx.trainingRun.findUnique.mockResolvedValue({ id: 'r', status });
      tx.trainingRun.findUniqueOrThrow.mockResolvedValue({
        proposedFormula: null,
        report: null,
      });
      await training().detail('r');
      expect(backend.get).not.toHaveBeenCalled();
    },
  );
  it('propagates database failures and fails open on Redis errors', async () => {
    tx.calculatorVersion.findFirst.mockResolvedValue({
      status: 'READY',
      modelVersions: [],
    });
    backend.get.mockRejectedValue(new Error('redis'));
    backend.set.mockRejectedValue(new Error('redis'));
    tx.calculatorVersion.findFirstOrThrow.mockResolvedValue({
      questions: [],
      decisionOptions: [],
    });
    await expect(service.getVersion('c', 'v')).resolves.toMatchObject({
      questions: [],
    });
    const error = new Error('database');
    tx.calculatorVersion.findFirstOrThrow.mockRejectedValue(error);
    await expect(service.getVersion('c', 'v')).rejects.toBe(error);
  });
  it('isolates keys by entity and version', () => {
    expect(
      new Set([
        questionnaireVersionDetailsKey('c', 'v'),
        questionnaireVersionDetailsKey('c', 'v2'),
        questionnaireVersionDetailsKey('c2', 'v'),
        modelVersionDetailsKey('c', 'v', 'm'),
        modelVersionDetailsKey('c', 'v', 'm2'),
        trainingRunResultKey('r'),
        trainingRunResultKey('r2'),
      ]).size,
    ).toBe(7);
  });
});
