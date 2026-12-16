import { NotificationsService } from '@/push/notifications.service';
import { CognitoService } from '@/auth/cognito.service';
import { ValidationPipe } from '@nestjs/common';
import { CalculatorManagementService } from '@/calculators/calculator-management.service';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { Test } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { TrainingModule } from '@/training/training.module';
import { PrismaService } from '@/prisma/prisma.service';
import { TrainingService } from '@/training/training.service';
import type { CreateTrainingRunDto } from '@/training/training.dto';
import type { ScoringDto } from '@/calculators/management.dto';
import type { WorkerPayload } from '@/training/worker-payload';
import { Prisma } from '@/generated/prisma/client';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';

// Explicit disposable database only. No fallback to application DATABASE_URL.
describe('Training snapshot + internal API (real PostgreSQL)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let service: TrainingService;
  let actor: string;
  let clinicians: string[];
  let publicUser: string;
  let calculatorId: string;
  let otherVersion: string;
  let input: CreateTrainingRunDto;
  const marker = randomUUID();
  const replacements = new Map<string, string>();
  const fixture = JSON.parse(
    readFileSync(
      resolve(__dirname, '../../worker/tests/fixtures/ordinal.json'),
      'utf8',
    ),
    (_key, value: unknown) => {
      if (typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value)) {
        if (!replacements.has(value)) replacements.set(value, randomUUID());
        return replacements.get(value);
      }
      return value;
    },
  ) as WorkerPayload;
  const token = 'fixture-worker-secret';
  const call = (
    method: 'POST' | 'GET',
    id: string,
    action: 'claim' | 'dataset' | 'result' | 'lease',
    secret = token,
    payload?: object,
  ) =>
    app.inject({
      method,
      url: `/api/v1/internal/training-runs/${id}/${action}`,
      headers: secret ? { authorization: `Bearer ${secret}` } : {},
      ...(payload ? { payload } : {}),
    });

  beforeAll(async () => {
    if (!process.env.TRAINING_TEST_DATABASE_URL)
      throw new Error(
        'Set TRAINING_TEST_DATABASE_URL to a migrated disposable PostgreSQL database.',
      );
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              DATABASE_URL: process.env.TRAINING_TEST_DATABASE_URL,
              TRAINING_WORKER_TOKEN: token,
              RABBITMQ_ENABLED: 'false',
              PUSH_ENABLED: 'false',
            }),
          ],
        }),
        TrainingModule,
      ],
    })
      .overrideProvider(CognitoService)
      .useValue({ verifyAccessToken: async (sub: string) => ({ sub }) })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      { logger: false },
    );
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
    service = app.get(TrainingService);
    clinicians = [];
    for (let i = 0; i < 4; i++)
      clinicians.push(
        (
          await prisma.user.create({
            data: { sub: `${marker}-${i}`, role: 'CLINICIAN' },
          })
        ).id,
      );
    actor = clinicians[0];
    publicUser = (
      await prisma.user.create({ data: { sub: `${marker}-public` } })
    ).id;
    calculatorId = (
      await prisma.calculator.create({
        data: {
          name: marker,
          createdBy: actor,
          updatedBy: actor,
        },
      })
    ).id;
    const m = fixture.baseModel;
    await prisma.calculatorVersion.create({
      data: {
        id: m.calculatorVersionId,
        calculatorId,
        version: 1,
        status: 'READY',
        createdBy: actor,
        updatedBy: actor,
        questions: {
          create: m.questions.map((q, i) => ({
            id: q.id,
            type: q.type,
            prompt: `Question ${i}`,
            position: i + 1,
            options: {
              create: q.options.map((o, j) => ({
                id: o.id,
                label: `Option ${j}`,
                position: j + 1,
              })),
            },
          })),
        },
        decisionOptions: {
          create: m.decisionOptions.map((d) => ({
            ...d,
            label: `Decision ${d.position}`,
          })),
        },
      },
    });
    // Second questionnaire with its own IDs, to test scope and invalid feedback.
    const v2 = await prisma.calculatorVersion.create({
      data: {
        calculatorId,
        version: 2,
        status: 'READY',
        createdBy: actor,
        updatedBy: actor,
        decisionOptions: { create: { label: 'Foreign', position: 1 } },
      },
      include: { decisionOptions: true },
    });
    otherVersion = v2.id;
    const models: string[] = [];
    for (let version = 1; version <= 2; version++) {
      const row = await prisma.modelVersion.create({
        data: {
          ...(version === 1 ? { id: m.modelVersionId } : {}),
          calculatorVersionId: m.calculatorVersionId,
          version,
          status: 'READY',
          source: 'MANUAL',
          createdBy: actor,
          updatedBy: actor,
          questionScoringRules: {
            create: m.formula.questionRules.map((r) => ({
              questionId: r.questionId,
              weight: r.weight,
              scoringMethod: r.scoringMethod,
              optionScoringRules: { create: r.optionRules },
            })),
          },
          decisionScoringRules: { create: m.formula.decisionRules },
        },
      });
      models.push(row.id);
    }
    const foreignModel = await prisma.modelVersion.create({
      data: {
        calculatorVersionId: v2.id,
        version: 1,
        source: 'MANUAL',
        status: 'READY',
        createdBy: actor,
        updatedBy: actor,
      },
    });
    for (const [i, s] of fixture.samples.entries()) {
      await prisma.assessment.create({
        data: {
          id: s.assessmentId,
          modelVersionId: models[i % 2],
          answers: s.answers as unknown as PrismaJson,
          score: '0',
          decisionOptionId: m.decisionOptions[0].id,
          feedback: {
            create: [
              // Agreement exactly .75. PUBLIC and out-of-scope clinician votes must not count.
              ...clinicians.map((reviewerId, j) => ({
                reviewerId,
                decisionOptionId:
                  j < 3
                    ? s.labelDecisionOptionId
                    : m.decisionOptions.find(
                        (d) => d.id !== s.labelDecisionOptionId,
                      )!.id,
              })),
              {
                reviewerId: publicUser,
                decisionOptionId: m.decisionOptions.find(
                  (d) => d.id !== s.labelDecisionOptionId,
                )!.id,
              },
            ],
          },
        },
      });
    }
    // A same-version assessment with valid-looking foreign decision feedback is excluded.
    await prisma.assessment.create({
      data: {
        modelVersionId: models[0],
        answers: [],
        score: '0',
        decisionOptionId: m.decisionOptions[0].id,
        feedback: {
          create: {
            reviewerId: actor,
            decisionOptionId: v2.decisionOptions[0].id,
          },
        },
      },
    });
    // No feedback, tie, insufficient agreement, and another questionnaire are excluded.
    for (const kind of ['empty', 'tie', 'low', 'foreign']) {
      const votes =
        kind === 'tie'
          ? [0, 1]
          : kind === 'low'
            ? [0, 0, 1]
            : kind === 'foreign'
              ? [0]
              : [];
      await prisma.assessment.create({
        data: {
          modelVersionId: kind === 'foreign' ? foreignModel.id : models[0],
          answers: [],
          score: '0',
          decisionOptionId: m.decisionOptions[0].id,
          feedback: {
            create: votes.map((rank, i) => ({
              reviewerId: clinicians[i],
              decisionOptionId: m.decisionOptions[rank].id,
            })),
          },
        },
      });
    }
    input = {
      calculatorVersionId: m.calculatorVersionId,
      baseModelVersionId: m.modelVersionId,
      config: {
        consensusThreshold: 0.75,
        seed: 42,
        splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 20 },
        ordinal: fixture.ordinal,
      },
    };
  }, 30000);

  afterAll(async () => {
    try {
      if (calculatorId)
        await prisma.$transaction(async (tx) => {
          const modelScope = { calculatorVersion: { calculatorId } };
          await tx.trainingSample.deleteMany({
            where: { trainingRun: { baseModelVersion: modelScope } },
          });
          await tx.modelVersion.updateMany({
            where: { calculatorVersion: { calculatorId } },
            data: { trainingRunId: null },
          });
          await tx.trainingRun.deleteMany({
            where: { baseModelVersion: modelScope },
          });
          await tx.feedback.deleteMany({
            where: { assessment: { modelVersion: modelScope } },
          });
          await tx.assessment.deleteMany({
            where: { modelVersion: modelScope },
          });
          await tx.modelQuestionOptionScoringRule.deleteMany({
            where: {
              modelQuestionScoringRule: { modelVersion: modelScope },
            },
          });
          await tx.modelQuestionScoringRule.deleteMany({
            where: { modelVersion: modelScope },
          });
          await tx.modelDecisionScoringRule.deleteMany({
            where: { modelVersion: modelScope },
          });
          await tx.modelVersion.deleteMany({ where: modelScope });
          await tx.questionOption.deleteMany({
            where: { question: { calculatorVersion: { calculatorId } } },
          });
          await tx.question.deleteMany({
            where: { calculatorVersion: { calculatorId } },
          });
          await tx.decisionOption.deleteMany({
            where: { calculatorVersion: { calculatorId } },
          });
          await tx.calculatorVersion.deleteMany({ where: { calculatorId } });
          await tx.calculator.delete({ where: { id: calculatorId } });
          await tx.notification.deleteMany({
            where: { user: { sub: { startsWith: marker } } },
          });
          await tx.user.deleteMany({ where: { sub: { startsWith: marker } } });
        });
    } finally {
      await app?.close();
    }
  });

  const clinicianCall = (
    method: 'POST' | 'GET',
    path = '',
    payload?: object,
    sub = marker + '-0',
  ) =>
    app.inject({
      method,
      url: '/api/v1/training-runs' + path,
      headers: sub ? { authorization: 'Bearer ' + sub } : {},
      ...(payload ? { payload } : {}),
    });
  it('protects every clinician route and validates creation and pagination', async () => {
    for (const [method, path] of [
      ['POST', ''],
      ['GET', ''],
      ['GET', '/' + randomUUID()],
      ['POST', '/' + randomUUID() + '/cancel'],
      ['POST', '/' + randomUUID() + '/accept'],
    ] as const) {
      expect(
        (await clinicianCall(method, path, undefined, '')).statusCode,
      ).toBe(401);
      expect(
        (await clinicianCall(method, path, undefined, marker + '-public'))
          .statusCode,
      ).toBe(403);
    }
    expect(
      (await clinicianCall('POST', '', { ...input, requestedById: actor }))
        .statusCode,
    ).toBe(400);
    expect((await clinicianCall('GET', '?pageSize=101')).statusCode).toBe(400);
    expect((await clinicianCall('GET', '?sortBy=config')).statusCode).toBe(400);
    expect((await clinicianCall('GET', '?from=2026-02-30')).statusCode).toBe(
      400,
    );
    const created = await clinicianCall('POST', '', input);
    expect(created.statusCode).toBe(202);
    const run = created.json();
    const detail = (await clinicianCall('GET', '/' + run.id)).json();
    expect(detail.requestedById).toBe(actor);
    expect(detail).not.toHaveProperty('datasetSnapshot');
    const query =
      '?calculatorId=' +
      calculatorId +
      '&calculatorVersionId=' +
      input.calculatorVersionId +
      '&baseModelVersionId=' +
      input.baseModelVersionId +
      '&status=QUEUED&pageSize=1&sortBy=createdAt&sortOrder=asc';
    const first = (await clinicianCall('GET', query)).json();
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).not.toHaveProperty('report');
    expect(first.items[0]).not.toHaveProperty('proposedFormula');
    expect(first.totalPages).toBe(first.total);
    await clinicianCall('POST', '', input);
    const page1 = (await clinicianCall('GET', query)).json();
    const page2 = (await clinicianCall('GET', query + '&page=2')).json();
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].id).not.toBe(page1.items[0].id);
    expect((await clinicianCall('GET', '/' + randomUUID())).statusCode).toBe(
      404,
    );
  });
  it('makes cancellation durable against claims, callbacks and recovery', async () => {
    const queued = await service.createRun(input, actor);
    await Promise.allSettled([
      service.claim(queued.id),
      service.cancel(queued.id),
    ]);
    expect((await service.detail(queued.id)).status).toBe('CANCELLED');
    await expect(service.claim(queued.id)).rejects.toThrow();
    const run = await service.createRun(input, actor);
    const claim = await service.claim(run.id);
    await Promise.allSettled([
      service.cancel(run.id),
      service.result(run.id, {
        attempt: claim.attempt,
        status: 'FAILED',
        errorCode: 'TRAINING_ERROR',
      }),
    ]);
    const saved = await service.detail(run.id);
    expect(['FAILED', 'CANCELLED']).toContain(saved.status);
    expect((await service.cancel(run.id)).status).toBe(saved.status);
    const cancelled = await service.createRun(input, actor);
    const active = await service.claim(cancelled.id);
    await service.cancel(cancelled.id);
    await expect(
      service.result(cancelled.id, {
        attempt: active.attempt,
        status: 'FAILED',
        errorCode: 'TRAINING_ERROR',
      }),
    ).rejects.toThrow();
    const expired = await service.createRun(input, actor);
    await service.claim(expired.id);
    await prisma.trainingRun.update({
      where: { id: expired.id },
      data: { leaseExpiresAt: new Date(0) },
    });
    await Promise.all([
      service.cancel(expired.id),
      app.get(TrainingDispatcher).dispatchDue(),
    ]);
    expect((await service.detail(expired.id)).status).toBe('CANCELLED');
    await expect(service.claim(expired.id)).rejects.toThrow();
    await app.get(TrainingDispatcher).dispatchDue();
    expect((await service.detail(cancelled.id)).status).toBe('CANCELLED');
    await expect(
      service.renewLease(cancelled.id, active.attempt),
    ).rejects.toThrow();
  });

  it('previews the same source dataset as create without persisting or dispatching', async () => {
    const runsBefore = await prisma.trainingRun.count();
    const samplesBefore = await prisma.trainingSample.count();
    const kick = jest.spyOn(app.get(TrainingDispatcher), 'kick');
    try {
      expect(
        (await clinicianCall('POST', '/preview', input, '')).statusCode,
      ).toBe(401);
      expect(
        (await clinicianCall('POST', '/preview', input, marker + '-public'))
          .statusCode,
      ).toBe(403);
      const response = await clinicianCall('POST', '/preview', input);
      expect(response.statusCode).toBe(200);
      const preview = response.json();
      expect(preview).toMatchObject({
        consideredAssessmentCount: 20,
        eligibleSampleCount: 18,
        excludedCounts: { tiedVotes: 1, belowConsensusThreshold: 1 },
        canTrain: true,
      });
      expect(await prisma.trainingRun.count()).toBe(runsBefore);
      expect(await prisma.trainingSample.count()).toBe(samplesBefore);
      expect(kick).not.toHaveBeenCalled();
      const run = (await clinicianCall('POST', '', input)).json();
      const frozen = await prisma.trainingRun.findUniqueOrThrow({
        where: { id: run.id },
      });
      const snapshot = frozen.datasetSnapshot as unknown as WorkerPayload;
      expect(snapshot.samples).toHaveLength(preview.eligibleSampleCount);
      expect(preview.labelCounts).toEqual(
        fixture.baseModel.decisionOptions.map((d) => ({
          decisionOptionId: d.id,
          count: snapshot.samples.filter(
            (sample) => sample.labelDecisionOptionId === d.id,
          ).length,
        })),
      );
      expect(preview.splitCounts).toEqual(
        Object.fromEntries(
          ['TRAIN', 'VALIDATION', 'TEST'].map((split) => [
            split,
            snapshot.samples.filter((sample) => sample.split === split).length,
          ]),
        ),
      );
      const insufficient = {
        ...input,
        config: { ...input.config, consensusThreshold: 1 },
      };
      const empty = await clinicianCall('POST', '/preview', insufficient);
      expect(empty.statusCode).toBe(200);
      expect(empty.json()).toMatchObject({
        eligibleSampleCount: 0,
        canTrain: false,
        reasons: [
          { code: 'EMPTY_SPLITS', splits: ['TRAIN', 'VALIDATION', 'TEST'] },
        ],
      });
      expect((await clinicianCall('POST', '', insufficient)).statusCode).toBe(
        400,
      );
    } finally {
      kick.mockRestore();
    }
  });

  it('creates QUEUED atomically with frozen answers, base formula, provenance and splits', async () => {
    const run = await service.createRun(input, actor);
    expect(run.status).toBe('QUEUED');
    const samples = await prisma.trainingSample.findMany({
      where: { trainingRunId: run.id },
    });
    expect(samples).toHaveLength(18);
    expect(new Set(samples.map((s) => s.split)).size).toBe(3);
    const stored = await prisma.trainingRun.findUniqueOrThrow({
      where: { id: run.id },
    });
    expect(stored.config).toEqual(input.config);
    const snapshot = stored.datasetSnapshot as unknown as WorkerPayload;
    expect(
      snapshot.baseModel.formula.questionRules.find(
        (r) => r.scoringMethod === 'ANY_SELECTED',
      ),
    ).toMatchObject({ optionRules: [] });
    const provenance = samples.map(
      (s) => s.labelProvenance as { sourceModelVersionId: string },
    );
    expect(new Set(provenance.map((p) => p.sourceModelVersionId)).size).toBe(2);
    const payload = stored.datasetSnapshot as unknown as WorkerPayload;
    for (const sample of payload.samples) {
      const expected = fixture.samples.find(
        (s) => s.assessmentId === sample.assessmentId,
      )!;
      expect(sample.answers).toEqual(expected.answers);
      expect(sample.labelDecisionOptionId).toBe(expected.labelDecisionOptionId);
    }
    expect((await call('GET', run.id, 'dataset')).statusCode).toBe(409);
  });

  it('rolls back the run and snapshot when sample insert fails', async () => {
    const before = await prisma.trainingRun.count();
    // Force a real FK failure after the run insert inside the real transaction.
    const original = prisma.$transaction.bind(prisma);
    const spy = jest.spyOn(prisma, '$transaction').mockImplementation(
      async (
        fn: (client: Prisma.TransactionClient) => Promise<unknown>,
        options?: {
          isolationLevel?: Prisma.TransactionIsolationLevel;
          timeout?: number;
        },
      ) =>
        original(async (tx) => {
          const createMany = tx.trainingSample.createMany.bind(
            tx.trainingSample,
          );
          tx.trainingSample.createMany = (args) =>
            createMany({
              ...args,
              data: (args!.data as { assessmentId: string }[]).map((r) => ({
                ...r,
                assessmentId: randomUUID(),
              })),
            } as Parameters<typeof createMany>[0]);
          return fn(tx);
        }, options),
    );
    try {
      await expect(service.createRun(input, actor)).rejects.toThrow();
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.trainingRun.count()).toBe(before);
  });

  it('rejects invalid scope, actor, ordinal, config and undersized dataset', async () => {
    await expect(
      service.createRun({ ...input, calculatorVersionId: otherVersion }, actor),
    ).rejects.toThrow('not found');
    await expect(service.createRun(input, publicUser)).rejects.toThrow(
      'CLINICIAN',
    );
    const wrongOrder = structuredClone(input);
    wrongOrder.config.ordinal.decisionOptionIds.reverse();
    await expect(service.createRun(wrongOrder, actor)).rejects.toThrow(
      'ordinal',
    );
    await expect(
      service.createRun(
        { ...input, config: { ...input.config, consensusThreshold: 1 } },
        actor,
      ),
    ).rejects.toThrow('nonempty');
    const invalid = structuredClone(input);
    invalid.config.splitPercentages.TEST = 0;
    await expect(service.createRun(invalid, actor)).rejects.toThrow('config');
    await prisma.modelVersion.update({
      where: { id: input.baseModelVersionId },
      data: { status: 'DRAFT' },
    });
    try {
      await expect(service.createRun(input, actor)).rejects.toThrow('READY');
    } finally {
      await prisma.modelVersion.update({
        where: { id: input.baseModelVersionId },
        data: { status: 'READY' },
      });
    }
  });

  it('authenticates both routes, fails closed without server token, validates UUIDs and returns 404', async () => {
    const id = randomUUID();
    for (const [method, action] of [
      ['POST', 'claim'],
      ['GET', 'dataset'],
    ] as const) {
      expect((await call(method, id, action, '')).statusCode).toBe(401);
      expect((await call(method, id, action, 'wrong')).statusCode).toBe(401);
      const missing = await call(method, id, action);
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({ statusCode: 404 });
      expect((await call(method, 'invalid', action)).statusCode).toBe(400);
      const config = app.get(ConfigService);
      for (const disabled of ['', undefined, '   ']) {
        config.set('TRAINING_WORKER_TOKEN', disabled);
        try {
          const response = await call(method, id, action);
          expect(response.statusCode).toBe(401);
          expect(response.body).not.toContain(token);
        } finally {
          config.set('TRAINING_WORKER_TOKEN', token);
        }
      }
    }
    const unavailable = jest
      .spyOn(service, 'dataset')
      .mockRejectedValueOnce(new Error('private database exception'));
    try {
      const response = await call('GET', randomUUID(), 'dataset');
      expect(response.statusCode).toBe(503);
      expect(response.body).not.toContain('private');
    } finally {
      unavailable.mockRestore();
    }
  });

  it('allows exactly one of two concurrent HTTP claims, including DB attempt count', async () => {
    const legacy = await prisma.trainingRun.create({
      data: {
        baseModelVersionId: input.baseModelVersionId,
        requestedById: actor,
        config: {},
      },
    });
    expect((await call('POST', legacy.id, 'claim')).statusCode).toBe(409);
    expect((await call('GET', legacy.id, 'dataset')).statusCode).toBe(409);
    const run = await service.createRun(input, actor);
    const responses = await Promise.all([
      call('POST', run.id, 'claim'),
      call('POST', run.id, 'claim'),
    ]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const claimed = await prisma.trainingRun.findUniqueOrThrow({
      where: { id: run.id },
    });
    expect(claimed).toMatchObject({
      status: 'RUNNING',
      attemptCount: 1,
    });
    expect(claimed.startedAt).toBeInstanceOf(Date);
    for (const status of ['SUCCEEDED', 'FAILED', 'CANCELLED'] as const) {
      await prisma.trainingRun.update({
        where: { id: run.id },
        data: { status },
      });
      expect((await call('POST', run.id, 'claim')).statusCode).toBe(409);
      expect((await call('GET', run.id, 'dataset')).statusCode).toBe(409);
    }
  });

  it('fences expired attempts, validates real Python output, and makes terminal callbacks idempotent', async () => {
    const run = await service.createRun(input, actor);
    const first = await service.claim(run.id);
    const payload = await service.dataset(run.id);
    const worker = resolve(__dirname, '../../worker');
    const python =
      process.env.TRAINING_TEST_PYTHON ??
      resolve(
        worker,
        process.platform === 'win32'
          ? '.venv/Scripts/python.exe'
          : '.venv/bin/python',
      );
    const trained = spawnSync(
      python,
      [
        '-c',
        'import json,sys; from cdss_worker.training import train; print(json.dumps(train(json.load(sys.stdin))))',
      ],
      {
        cwd: worker,
        env: { ...process.env, PYTHONPATH: resolve(worker, 'src') },
        input: JSON.stringify(payload),
        encoding: 'utf8',
      },
    );
    expect(trained.status).toBe(0);
    const output = JSON.parse(trained.stdout) as {
      proposedFormula: Record<string, unknown>;
      report: Record<string, unknown>;
    };
    expect(
      (
        await call('POST', run.id, 'result', '', {
          attempt: first.attempt,
          status: 'SUCCEEDED',
          ...output,
        })
      ).statusCode,
    ).toBe(401);
    const invalid = structuredClone(output);
    invalid.report.baseModelVersionId = randomUUID();
    expect(
      (
        await call('POST', run.id, 'result', token, {
          attempt: first.attempt,
          status: 'SUCCEEDED',
          ...invalid,
        })
      ).statusCode,
    ).toBe(400);
    await prisma.trainingRun.update({
      where: { id: run.id },
      data: { leaseExpiresAt: new Date(Date.now() - 1000) },
    });
    await app.get(TrainingDispatcher).dispatchDue();
    const next = await service.claim(run.id);
    expect(next.attempt).toBe(first.attempt + 1);
    expect(
      (await call('POST', run.id, 'lease', token, { attempt: first.attempt }))
        .statusCode,
    ).toBe(409);
    expect(
      (
        await call('POST', run.id, 'result', token, {
          attempt: first.attempt,
          status: 'SUCCEEDED',
          ...output,
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (await call('POST', run.id, 'lease', token, { attempt: next.attempt }))
        .statusCode,
    ).toBe(200);
    const result = { attempt: next.attempt, status: 'SUCCEEDED', ...output };
    const callbacks = await Promise.all([
      call('POST', run.id, 'result', token, result),
      call('POST', run.id, 'result', token, result),
    ]);
    expect(callbacks.map((r) => r.statusCode)).toEqual([200, 200]);
    const stored = await prisma.trainingRun.findUniqueOrThrow({
      where: { id: run.id },
    });
    expect(stored.status).toBe('SUCCEEDED');
    expect(stored.proposedFormula).toEqual(output.proposedFormula);
    expect(stored.report).toEqual(output.report);
    expect((await clinicianCall('GET', '/' + run.id)).json().report).toEqual(
      output.report,
    );
    const accept = await Promise.all([
      clinicianCall('POST', '/' + run.id + '/accept'),
      clinicianCall('POST', '/' + run.id + '/accept'),
    ]);
    expect(accept.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(accept[0].json().id).toBe(accept[1].json().id);
    expect(accept[0].json()).toMatchObject({
      status: 'DRAFT',
      source: 'TRAINING',
      parentModelId: input.baseModelVersionId,
      trainingRunId: run.id,
      questionRules: expect.arrayContaining(
        (output.proposedFormula as unknown as ScoringDto).questionRules.map(
          (r) => ({
            ...r,
            weight: new Prisma.Decimal(r.weight).toString(),
            optionRules: expect.arrayContaining(
              r.optionRules.map((o) => ({
                ...o,
                weight: new Prisma.Decimal(o.weight).toString(),
              })),
            ),
          }),
        ),
      ),
      decisionRules: expect.arrayContaining(
        (output.proposedFormula as unknown as ScoringDto).decisionRules.map(
          (r) => ({
            ...r,
            minScore: new Prisma.Decimal(r.minScore).toString(),
          }),
        ),
      ),
    });
    expect(
      await prisma.modelVersion.count({ where: { trainingRunId: run.id } }),
    ).toBe(1);
    const rollbackRun = await prisma.trainingRun.create({
      data: {
        baseModelVersionId: input.baseModelVersionId,
        requestedById: actor,
        status: 'SUCCEEDED',
        config: {},
        datasetSnapshot: stored.datasetSnapshot as Prisma.InputJsonValue,
        proposedFormula: stored.proposedFormula as Prisma.InputJsonValue,
      },
    });
    const originalTransaction = prisma.$transaction.bind(prisma);
    const failure = jest
      .spyOn(prisma, '$transaction')
      .mockImplementation(
        async (
          fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
          options?: object,
        ) =>
          originalTransaction(async (tx) => {
            tx.modelDecisionScoringRule.createMany = () =>
              Promise.reject(new Error('Injected rules failure')) as never;
            return fn(tx);
          }, options),
      );
    try {
      await expect(
        app
          .get(CalculatorManagementService)
          .acceptTrainingRun(rollbackRun.id, actor),
      ).rejects.toThrow('Injected rules failure');
    } finally {
      failure.mockRestore();
    }
    expect(
      await prisma.modelVersion.count({
        where: { trainingRunId: rollbackRun.id },
      }),
    ).toBe(0);
    expect(
      (
        await call('POST', run.id, 'result', token, {
          attempt: next.attempt,
          status: 'FAILED',
          errorCode: 'TRAINING_ERROR',
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await prisma.trainingRun.findUniqueOrThrow({ where: { id: run.id } }))
        .proposedFormula,
    ).toEqual(stored.proposedFormula);
    const failed = await service.createRun(input, actor);
    const attempt = await service.claim(failed.id);
    expect(
      (
        await call('POST', failed.id, 'result', token, {
          attempt: attempt.attempt,
          status: 'FAILED',
          errorCode: 'TRAINING_INPUT_ERROR',
        })
      ).statusCode,
    ).toBe(200);
    const exhausted = await service.createRun(input, actor);
    await prisma.trainingRun.update({
      where: { id: exhausted.id },
      data: {
        status: 'RUNNING',
        attemptCount: 3,
        leaseExpiresAt: new Date(Date.now() - 1000),
      },
    });
    await app.get(TrainingDispatcher).dispatchDue();
    expect(
      await prisma.trainingRun.findUnique({ where: { id: exhausted.id } }),
    ).toMatchObject({
      status: 'FAILED',
      errorCode: 'WORKER_ATTEMPTS_EXHAUSTED',
    });
  }, 30000);

  const live = process.env.TRAINING_TEST_AMQP_URL ? it : it.skip;
  live(
    'dispatches after broker recovery, runs the real Pika/SciPy consumer, and tolerates lost confirms and duplicates',
    async () => {
      // Existing tests leave their own unused QUEUED runs; do not consume those fixtures.
      await prisma.trainingRun.updateMany({
        where: {
          baseModelVersionId: input.baseModelVersionId,
          status: 'QUEUED',
        },
        data: { status: 'CANCELLED' },
      });
      const config = new ConfigService({
        RABBITMQ_ENABLED: 'true',
        RABBITMQ_URL: process.env.TRAINING_TEST_AMQP_URL,
        RABBITMQ_EXCHANGE: `training-${marker}`,
        TRAINING_QUEUE: `training-${marker}`,
        TRAINING_REDELIVERY_MS: '1000',
      });
      const rabbit = new RabbitmqService(config);
      const events = app.get(TrainingEventsService);
      const dispatch = new TrainingDispatcher(
        prisma,
        rabbit,
        config,
        events,
        app.get(NotificationsService),
      );
      const liveService = new TrainingService(
        prisma,
        config,
        dispatch,
        events,
        app.get(NotificationsService),
      );
      const run = await liveService.createRun(input, actor);
      await dispatch.dispatchDue(); // Not yet connected: creation and snapshot still committed.
      expect(
        (await prisma.trainingRun.findUniqueOrThrow({ where: { id: run.id } }))
          .status,
      ).toBe('QUEUED');
      let workerProcess: ChildProcess | undefined;
      let workerContainer: string | undefined;
      const waitFor = async (
        predicate: () => Promise<boolean>,
        timeout = 30000,
      ) => {
        const deadline = Date.now() + timeout;
        while (Date.now() < deadline) {
          if (await predicate()) return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        throw new Error('Timed out waiting for training integration state');
      };
      try {
        rabbit.onModuleInit();
        await waitFor(() => Promise.resolve(rabbit.isAvailable()));
        const publish = rabbit.publish.bind(rabbit);
        const confirmLost = jest
          .spyOn(rabbit, 'publish')
          .mockImplementationOnce(async (message, key) => {
            await publish(message, key);
            throw new Error('Simulated lost publisher confirm');
          });
        await dispatch.dispatchDue();
        confirmLost.mockRestore();
        // Retry reservation expiry republishes the same run safely before worker starts.
        await prisma.trainingRun.update({
          where: { id: run.id },
          data: { leaseExpiresAt: new Date(0) },
        });
        await dispatch.dispatchDue();
        const containerImage = process.env.TRAINING_TEST_WORKER_IMAGE;
        await app.listen(0, containerImage ? '0.0.0.0' : '127.0.0.1');
        const address = await app.getUrl();
        const worker = resolve(__dirname, '../../worker');
        const python =
          process.env.TRAINING_TEST_PYTHON ??
          resolve(
            worker,
            process.platform === 'win32'
              ? '.venv/Scripts/python.exe'
              : '.venv/bin/python',
          );
        const originalDataset = service.dataset.bind(service);
        let releaseDataset: () => void = () => {};
        const datasetGate = new Promise<void>((resolve) => {
          releaseDataset = resolve;
        });
        const delayedDataset = jest
          .spyOn(service, 'dataset')
          .mockImplementationOnce(async (id) => {
            const snapshot = await originalDataset(id);
            if (process.env.TRAINING_TEST_RABBIT_MANAGEMENT_URL)
              await datasetGate;
            return snapshot;
          });
        const workerEnv = {
          ...process.env,
          PYTHONPATH: resolve(worker, 'src'),
          PYTHONUNBUFFERED: '1',
          RABBITMQ_URL: process.env.TRAINING_TEST_AMQP_URL,
          RABBITMQ_EXCHANGE: `training-${marker}`,
          TRAINING_QUEUE: `training-${marker}`,
          TRAINING_API_URL: `${address}/api/v1`,
          TRAINING_WORKER_TOKEN: token,
          RABBITMQ_HEARTBEAT: '5',
          RABBITMQ_RECONNECT_DELAY: '1',
          TRAINING_HTTP_TIMEOUT: '30',
        };
        let executable = python;
        let args = ['-m', 'cdss_worker'];
        if (containerImage) {
          workerContainer = `ibcs-training2b-worker-${marker}`;
          const amqp = new URL(workerEnv.RABBITMQ_URL!);
          amqp.hostname = 'host.docker.internal';
          workerEnv.RABBITMQ_URL = amqp.toString();
          workerEnv.TRAINING_API_URL = `http://host.docker.internal:${new URL(address).port}/api/v1`;
          executable = 'docker';
          args = [
            'run',
            '--rm',
            '--name',
            workerContainer,
            '--add-host',
            'host.docker.internal:host-gateway',
            ...[
              'RABBITMQ_URL',
              'RABBITMQ_EXCHANGE',
              'TRAINING_QUEUE',
              'TRAINING_API_URL',
              'TRAINING_WORKER_TOKEN',
              'RABBITMQ_HEARTBEAT',
              'RABBITMQ_RECONNECT_DELAY',
              'TRAINING_HTTP_TIMEOUT',
            ].flatMap((key) => ['-e', key]),
            containerImage,
          ];
        }
        workerProcess = spawn(executable, args, {
          cwd: worker,
          windowsHide: true,
          env: workerEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let sawDisconnect = false;
        const observe = (chunk: Buffer) => {
          if (chunk.toString().includes('RabbitMQ connection lost'))
            sawDisconnect = true;
        };
        workerProcess.stdout?.on('data', observe);
        workerProcess.stderr?.on('data', observe);
        if (process.env.TRAINING_TEST_RABBIT_MANAGEMENT_URL) {
          await waitFor(
            async () =>
              (
                await prisma.trainingRun.findUniqueOrThrow({
                  where: { id: run.id },
                })
              ).status === 'RUNNING',
          );
          const amqp = new URL(process.env.TRAINING_TEST_AMQP_URL!);
          const headers = {
            authorization:
              'Basic ' +
              Buffer.from(
                `${decodeURIComponent(amqp.username)}:${decodeURIComponent(amqp.password)}`,
              ).toString('base64'),
          };
          const management = process.env.TRAINING_TEST_RABBIT_MANAGEMENT_URL;
          let pikaName: string | undefined;
          await waitFor(async () => {
            const response = await fetch(`${management}/api/connections`, {
              headers,
            });
            const connections = (await response.json()) as {
              name: string;
              client_properties: { product?: string };
            }[];
            pikaName = connections.find((c) =>
              c.client_properties.product?.toLowerCase().includes('pika'),
            )?.name;
            return !!pikaName;
          });
          const closed = await fetch(
            `${management}/api/connections/${encodeURIComponent(pikaName!)}`,
            { method: 'DELETE', headers },
          );
          expect(closed.status).toBe(204);
        }
        releaseDataset();
        await waitFor(
          async () =>
            (
              await prisma.trainingRun.findUniqueOrThrow({
                where: { id: run.id },
              })
            ).status === 'SUCCEEDED',
          45000,
        );
        const stored = await prisma.trainingRun.findUniqueOrThrow({
          where: { id: run.id },
        });
        delayedDataset.mockRestore();
        if (process.env.TRAINING_TEST_RABBIT_MANAGEMENT_URL)
          await waitFor(() => Promise.resolve(sawDisconnect));
        expect(stored.attemptCount).toBe(1);
        expect(stored.proposedFormula).not.toBeNull();
        expect(stored.report).not.toBeNull();
        await publish({ trainingRunId: run.id }, 'training.run');
        // Simulate death after a different run was claimed, then expire its lease.
        const crashed = await service.createRun(input, actor);
        const abandoned = await service.claim(crashed.id);
        await prisma.trainingRun.update({
          where: { id: crashed.id },
          data: { leaseExpiresAt: new Date(0) },
        });
        await dispatch.dispatchDue();
        await waitFor(
          async () =>
            (
              await prisma.trainingRun.findUniqueOrThrow({
                where: { id: crashed.id },
              })
            ).status === 'SUCCEEDED',
          45000,
        );
        expect(
          (
            await prisma.trainingRun.findUniqueOrThrow({
              where: { id: crashed.id },
            })
          ).attemptCount,
        ).toBe(2);
        expect(
          (
            await call('POST', crashed.id, 'result', token, {
              attempt: abandoned.attempt,
              status: 'FAILED',
              errorCode: 'TRAINING_ERROR',
            })
          ).statusCode,
        ).toBe(409);
        expect(
          (
            await prisma.trainingRun.findUniqueOrThrow({
              where: { id: run.id },
            })
          ).attemptCount,
        ).toBe(1);
      } finally {
        if (workerContainer)
          spawnSync('docker', ['stop', workerContainer], {
            windowsHide: true,
            stdio: 'ignore',
            timeout: 40000,
          });
        if (workerProcess && workerProcess.exitCode === null) {
          const exited = new Promise<void>((resolve) =>
            workerProcess!.once('exit', () => resolve()),
          );
          workerProcess.kill();
          await exited;
        }
        await dispatch.onApplicationShutdown();
        await rabbit.onApplicationShutdown();
      }
    },
    120000,
  );

  it('returns immutable GET payload after source edits and passes the real Python validator', async () => {
    const run = await service.createRun(input, actor);
    expect((await call('POST', run.id, 'claim')).statusCode).toBe(200);
    const before = await call('GET', run.id, 'dataset');
    expect(before.statusCode).toBe(200);
    const payload = before.json<WorkerPayload>();
    await prisma.feedback.updateMany({
      where: { assessmentId: fixture.samples[0].assessmentId },
      data: { decisionOptionId: fixture.baseModel.decisionOptions[2].id },
    });
    await prisma.assessment.update({
      where: { id: fixture.samples[1].assessmentId },
      data: { answers: [] },
    });
    await prisma.modelQuestionScoringRule.updateMany({
      where: { modelVersionId: input.baseModelVersionId },
      data: { weight: '0' },
    });
    await prisma.decisionOption.update({
      where: { id: fixture.baseModel.decisionOptions[0].id },
      data: { position: 99 },
    });
    const after = await call('GET', run.id, 'dataset');
    expect(after.json()).toEqual(payload);
    expect(after.body).toBe(before.body);
    expect(Object.keys(payload).sort()).toEqual([
      'baseModel',
      'ordinal',
      'questionnaireVersionId',
      'samples',
      'scoringVersion',
    ]);
    expect(after.body).not.toContain('reviewerId');
    expect(after.body).not.toContain('labelProvenance');
    await expect(service.createRun(input, actor)).rejects.toThrow('invalid');
    const worker = resolve(__dirname, '../../worker');
    const python =
      process.env.TRAINING_TEST_PYTHON ??
      resolve(
        worker,
        process.platform === 'win32'
          ? '.venv/Scripts/python.exe'
          : '.venv/bin/python',
      );
    const parsed = spawnSync(
      python,
      [
        '-c',
        'import json,sys; from cdss_worker.training.core import validate_input; m,o,s=validate_input(json.load(sys.stdin)); print(sum(map(len,s.values())))',
      ],
      {
        cwd: worker,
        env: { ...process.env, PYTHONPATH: resolve(worker, 'src') },
        input: after.body,
        encoding: 'utf8',
      },
    );
    expect({
      status: parsed.status,
      stderr: parsed.stderr,
      error: parsed.error,
    }).toEqual({ status: 0, stderr: '', error: undefined });
    expect(parsed.stdout.trim()).toBe('18');
  });
});

// JSON data in the fixture is validated by the actual Python parser in the last test.
type PrismaJson = import('@/generated/prisma/client').Prisma.InputJsonValue;
