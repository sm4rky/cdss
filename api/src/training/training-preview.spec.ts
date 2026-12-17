import type { NotificationsService } from '@/push/notifications.service';
jest.mock('@/training/training-dispatcher', () => ({
  TrainingDispatcher: class {},
}));
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { TrainingService } from '@/training/training.service';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';
import { CreateTrainingRunDto } from '@/training/training.dto';
import type { WorkerPayload } from '@/training/worker-payload';
import { assignSplits, planSplits } from '@/training/dataset';
const fixture = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../../worker/tests/fixtures/ordinal.json'),
    'utf8',
  ),
) as WorkerPayload;

function setup() {
  const base = fixture.baseModel;
  const model = {
    id: base.modelVersionId,
    status: 'READY',
    calculatorVersion: {
      id: base.calculatorVersionId,
      status: 'READY',
      questions: base.questions,
      decisionOptions: base.decisionOptions,
    },
    questionScoringRules: base.formula.questionRules.map((r) => ({
      ...r,
      weight: new Prisma.Decimal(r.weight),
      optionScoringRules: r.optionRules.map((o) => ({
        ...o,
        weight: new Prisma.Decimal(o.weight),
      })),
    })),
    decisionScoringRules: base.formula.decisionRules.map((r) => ({
      ...r,
      minScore: new Prisma.Decimal(r.minScore),
    })),
  };
  const rows = fixture.samples.map((sample) => ({
    id: sample.assessmentId,
    answers: sample.answers,
    modelVersionId: base.modelVersionId,
    createdAt: new Date(0),
    feedback: [0, 1, 2, 3].map((i) => ({
      id: randomUUID(),
      reviewerId: randomUUID(),
      decisionOptionId:
        i < 3
          ? sample.labelDecisionOptionId
          : base.decisionOptions.find(
              (d) => d.id !== sample.labelDecisionOptionId,
            )!.id,
      updatedAt: new Date(0),
    })),
  }));
  const tx = {
    user: { findUnique: jest.fn().mockResolvedValue({ role: 'CLINICIAN' }) },
    modelVersion: {
      findFirst: jest.fn().mockResolvedValue(model),
      findMany: jest.fn().mockResolvedValue([{ id: model.id }]),
    },
    assessment: { findMany: jest.fn().mockResolvedValue(rows) },
    trainingRun: {
      create: jest
        .fn<
          Promise<{ id: string; status: 'QUEUED' }>,
          [{ data: { datasetSnapshot: WorkerPayload } }]
        >()
        .mockResolvedValue({ id: randomUUID(), status: 'QUEUED' }),
    },
    trainingSample: {
      createMany: jest
        .fn<Promise<{ count: number }>, [{ data: unknown[] }]>()
        .mockResolvedValue({ count: rows.length }),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const dispatcher = { kick: jest.fn() };
  const events = new TrainingEventsService();
  const changed = jest.spyOn(events, 'statusChanged');
  const service = new TrainingService(
    prisma as unknown as PrismaService,
    new ConfigService(),
    dispatcher as unknown as TrainingDispatcher,
    events,
    {} as NotificationsService,
  );
  const input: CreateTrainingRunDto = {
    calculatorVersionId: base.calculatorVersionId,
    baseModelVersionId: base.modelVersionId,
    config: {
      consensusThreshold: 0.75,
      seed: 42,
      splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 20 },
      ordinal: fixture.ordinal,
    },
  };
  return {
    model,
    service,
    tx,
    rows,
    input,
    dispatcher,
    changed,
    prisma,
    actor: randomUUID(),
  };
}

describe('Shared dataset preparation and preview', () => {
  it('uses selected sources and inclusive UTC dates for preview and frozen samples', async () => {
    const { service, tx, input, actor, rows } = setup();
    const other = randomUUID();
    const sourceIds = [input.baseModelVersionId, other];
    input.config.sourceModelVersionIds = sourceIds;
    input.config.from = '2026-12-01';
    input.config.to = '2026-12-17';
    tx.modelVersion.findMany.mockResolvedValue(sourceIds.map((id) => ({ id })));
    const selected = rows.slice(0, 5).map((r, i) => ({
      ...r,
      modelVersionId: sourceIds[i % 2],
      createdAt: new Date(
        i ? '2026-12-17T23:59:59.999Z' : '2026-12-01T00:00:00.000Z',
      ),
    }));
    tx.assessment.findMany.mockResolvedValue(selected);
    const preview = await service.preview(input, actor);
    await service.createRun(input, actor);
    expect(tx.modelVersion.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: sourceIds },
        calculatorVersionId: input.calculatorVersionId,
        status: 'READY',
      },
      select: { id: true },
    });
    for (const call of [1, 2]) {
      expect(tx.assessment.findMany).toHaveBeenNthCalledWith(
        call,
        expect.objectContaining({
          where: expect.objectContaining({
            modelVersionId: { in: sourceIds },
            modelVersion: { calculatorVersionId: input.calculatorVersionId },
            createdAt: {
              gte: new Date('2026-12-01T00:00:00.000Z'),
              lt: new Date('2026-12-18T00:00:00.000Z'),
            },
          }),
        }),
      );
    }
    const frozen = tx.trainingRun.create.mock.calls[0][0].data.datasetSnapshot;
    expect(frozen.datasetSelection).toEqual({
      sourceModelVersionIds: sourceIds,
      from: '2026-12-01T00:00:00.000Z',
      until: '2026-12-18T00:00:00.000Z',
    });
    expect(frozen.samples.map((s) => s.assessmentId)).toEqual(
      selected.map((s) => s.id),
    );
    expect(frozen.samples[1]).toMatchObject({
      sourceModelVersionId: other,
      assessmentCreatedAt: '2026-12-17T23:59:59.999Z',
    });
    expect(preview.eligibleSampleCount).toBe(frozen.samples.length);
  });
  it('rejects missing, non-READY or out-of-scope source models and invalid date ranges', async () => {
    const { service, tx, input, actor } = setup();
    input.config.sourceModelVersionIds = [randomUUID()];
    tx.modelVersion.findMany.mockResolvedValue([]);
    for (const method of ['preview', 'createRun'] as const) {
      await expect(service[method](input, actor)).rejects.toThrow(
        'Source models must be READY',
      );
    }
    delete input.config.sourceModelVersionIds;
    for (const dates of [
      { from: '2026-02-30' },
      { from: '2026-12-18', to: '2026-12-17' },
    ]) {
      Object.assign(input.config, dates);
      await expect(service.preview(input, actor)).rejects.toThrow();
    }
    expect(tx.assessment.findMany).not.toHaveBeenCalled();
    expect(tx.trainingRun.create).not.toHaveBeenCalled();
  });
  it('distinguishes an invalid base formula from insufficient assessments', async () => {
    const { service, tx, input, actor, model } = setup();
    const weighted = model.questionScoringRules.find(
      (r) => r.optionScoringRules.length,
    )!;
    for (const option of weighted.optionScoringRules)
      option.weight = new Prisma.Decimal('0.10');
    tx.assessment.findMany.mockResolvedValue([]);
    await expect(service.preview(input, actor)).rejects.toMatchObject({
      response: {
        code: 'INVALID_BASE_MODEL_SCORING',
        modelVersionId: input.baseModelVersionId,
        reason: `Option weights must sum to 100: ${weighted.questionId}`,
      },
    });
    expect(tx.assessment.findMany).not.toHaveBeenCalled();
  });
  it('publishes QUEUED only after snapshot transaction commits, never on rollback', async () => {
    const { service, tx, input, actor, changed, prisma, dispatcher } = setup();
    prisma.$transaction.mockImplementationOnce(async (fn) => {
      const run = await fn(tx);
      expect(changed).not.toHaveBeenCalled();
      return run;
    });
    const run = await service.createRun(input, actor);
    expect(changed).toHaveBeenCalledWith(run.id, 'QUEUED');
    changed.mockClear();
    dispatcher.kick.mockClear();
    prisma.$transaction.mockImplementationOnce(async (fn) => {
      await fn(tx);
      throw new Error('Commit failed');
    });
    await expect(service.createRun(input, actor)).rejects.toThrow(
      'Commit failed',
    );
    expect(changed).not.toHaveBeenCalled();
    expect(dispatcher.kick).not.toHaveBeenCalled();
  });
  it.each([
    { TRAIN: 60, VALIDATION: 20, TEST: 20 },
    { TRAIN: 34, VALIDATION: 33, TEST: 33 },
  ])(
    'matches frozen labels and splits for %j without preview side effects',
    async (splitPercentages) => {
      const { service, tx, input, actor, dispatcher } = setup();
      input.config.splitPercentages = splitPercentages;
      const preview = await service.preview(input, actor);
      expect(preview.canTrain).toBe(true);
      expect(tx.trainingRun.create).not.toHaveBeenCalled();
      expect(tx.trainingSample.createMany).not.toHaveBeenCalled();
      expect(dispatcher.kick).not.toHaveBeenCalled();
      expect(tx.assessment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            modelVersionId: undefined,
            modelVersion: { calculatorVersionId: input.calculatorVersionId },
            createdAt: { gte: undefined, lt: undefined },
            feedback: {
              some: {
                reviewer: { role: 'CLINICIAN' },
                decisionOptionId: { in: fixture.ordinal.decisionOptionIds },
              },
            },
          },
        }),
      );
      await service.createRun(input, actor);
      const snapshot =
        tx.trainingRun.create.mock.calls[0][0].data.datasetSnapshot;
      expect(preview.consideredAssessmentCount).toBe(fixture.samples.length);
      expect(preview.eligibleSampleCount).toBe(snapshot.samples.length);
      expect(preview.labelCounts).toEqual(
        fixture.baseModel.decisionOptions.map((d) => ({
          decisionOptionId: d.id,
          count: snapshot.samples.filter(
            (s) => s.labelDecisionOptionId === d.id,
          ).length,
        })),
      );
      expect(preview.splitCounts).toEqual(
        Object.fromEntries(
          ['TRAIN', 'VALIDATION', 'TEST'].map((split) => [
            split,
            snapshot.samples.filter((s) => s.split === split).length,
          ]),
        ),
      );
      expect(tx.trainingSample.createMany.mock.calls[0][0].data).toHaveLength(
        preview.eligibleSampleCount,
      );
      expect(dispatcher.kick).toHaveBeenCalledTimes(1);
    },
  );
  it('classifies ties before agreement and uses an inclusive consensus boundary', async () => {
    const { service, input, rows, tx, actor } = setup();
    const [a, b] = fixture.ordinal.decisionOptionIds;
    const feedback = (ids: string[]) =>
      ids.map((decisionOptionId) => ({
        ...rows[0].feedback[0],
        decisionOptionId,
      }));
    tx.assessment.findMany.mockResolvedValue([
      { ...rows[0], feedback: feedback([a, a, b, b]) },
      { ...rows[1], feedback: feedback([a, a, b]) },
      { ...rows[2], feedback: feedback([a, a, a, b]) },
    ]);
    const preview = await service.preview(input, actor);
    expect(preview).toMatchObject({
      consideredAssessmentCount: 3,
      eligibleSampleCount: 1,
      excludedCounts: { tiedVotes: 1, belowConsensusThreshold: 1 },
      canTrain: false,
      splitCounts: { TRAIN: 1, VALIDATION: 0, TEST: 0 },
      reasons: [{ code: 'EMPTY_SPLITS', splits: ['VALIDATION', 'TEST'] }],
    });
    expect(preview.labelCounts).toEqual(
      fixture.baseModel.decisionOptions.map((d) => ({
        decisionOptionId: d.id,
        count: d.id === a ? 1 : 0,
      })),
    );
    input.config.consensusThreshold = 1;
    expect((await service.preview(input, actor)).excludedCounts).toEqual({
      tiedVotes: 1,
      belowConsensusThreshold: 2,
    });
    await expect(service.createRun(input, actor)).rejects.toThrow('nonempty');
    input.config.consensusThreshold = 0.5;
    expect((await service.preview(input, actor)).eligibleSampleCount).toBe(2);
  });
  it.each([0, 1, 2])(
    'reports insufficient data (%i rows) without writing',
    async (count) => {
      const { service, input, rows, tx, actor, dispatcher } = setup();
      tx.assessment.findMany.mockResolvedValue(rows.slice(0, count));
      const preview = await service.preview(input, actor);
      expect(preview.canTrain).toBe(false);
      expect(preview.eligibleSampleCount).toBe(count);
      await expect(service.createRun(input, actor)).rejects.toThrow('nonempty');
      expect(tx.trainingRun.create).not.toHaveBeenCalled();
      expect(tx.trainingSample.createMany).not.toHaveBeenCalled();
      expect(dispatcher.kick).not.toHaveBeenCalled();
    },
  );
  it('reports empty splits despite enough samples when configured ratios round to zero', async () => {
    const { service, input, actor } = setup();
    input.config.splitPercentages = { TRAIN: 98, VALIDATION: 1, TEST: 1 };
    expect(await service.preview(input, actor)).toMatchObject({
      canTrain: false,
      splitCounts: { TRAIN: 18, VALIDATION: 0, TEST: 0 },
    });
    await expect(service.createRun(input, actor)).rejects.toThrow('nonempty');
  });
  it('re-reads data when create is called after preview', async () => {
    const { service, input, actor, tx } = setup();
    expect((await service.preview(input, actor)).canTrain).toBe(true);
    tx.assessment.findMany.mockResolvedValue([]);
    await expect(service.createRun(input, actor)).rejects.toThrow('nonempty');
  });
  it('keeps model/config/actor and stored answer validation for both callers', async () => {
    const { service, input, actor, tx, rows } = setup();
    for (const method of ['preview', 'createRun'] as const) {
      await expect(
        service[method](
          {
            ...input,
            config: {
              ...input.config,
              splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 19 },
            },
          },
          actor,
        ),
      ).rejects.toThrow('sum');
      await expect(service[method](input, 'bad')).rejects.toThrow(
        'clinician ID',
      );
      tx.user.findUnique.mockResolvedValueOnce({ role: 'PUBLIC' });
      await expect(service[method](input, actor)).rejects.toThrow('CLINICIAN');
      tx.modelVersion.findFirst.mockResolvedValueOnce(null);
      await expect(service[method](input, actor)).rejects.toThrow('not found');
      tx.assessment.findMany.mockResolvedValueOnce([
        { ...rows[0], answers: [{ questionId: randomUUID(), value: true }] },
      ]);
      await expect(service[method](input, actor)).rejects.toThrow();
    }
  });
  it('preserves the strict split wrapper and uses one allocation algorithm', () => {
    const { input } = setup();
    const ids = fixture.samples.map((s) => s.assessmentId);
    expect(assignSplits(ids, input.config)).toEqual(
      planSplits(ids, input.config).assigned,
    );
    expect(() => assignSplits([], input.config)).toThrow('nonempty');
  });
});
