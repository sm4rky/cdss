import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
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
import type { WorkerPayload } from '@/training/worker-payload';
import type { Prisma } from '@/generated/prisma/client';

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
    action: 'claim' | 'dataset',
    secret = token,
  ) =>
    app.inject({
      method,
      url: `/api/v1/internal/training-runs/${id}/${action}`,
      headers: secret ? { authorization: `Bearer ${secret}` } : {},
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
            }),
          ],
        }),
        TrainingModule,
      ],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      { logger: false },
    );
    app.setGlobalPrefix('api/v1');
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
          await tx.user.deleteMany({ where: { sub: { startsWith: marker } } });
        });
    } finally {
      await app?.close();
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
