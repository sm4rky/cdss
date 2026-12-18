import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import type { NotificationsService } from '@/push/notifications.service';
jest.mock('@/training/training-dispatcher', () => ({
  TrainingDispatcher: class {},
}));
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { TrainingController } from '@/training/training.controller';
import { TrainingService } from '@/training/training.service';
import { CalculatorManagementService } from '@/calculators/calculator-management.service';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { ClinicianGuard } from '@/auth/clinician.guard';
import { CognitoService } from '@/auth/cognito.service';
import { PrismaService } from '@/prisma/prisma.service';
import { TrainingListQueryDto } from '@/training/training-list.dto';
import { ConfigService } from '@nestjs/config';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';

describe('Clinician training HTTP boundary', () => {
  let app: NestFastifyApplication;
  const actorId = randomUUID();
  const id = randomUUID();
  const service = {
    preview: jest
      .fn()
      .mockResolvedValue({ canTrain: false, eligibleSampleCount: 0 }),
    createRun: jest.fn().mockResolvedValue({ id, status: 'QUEUED' }),
    list: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    detail: jest
      .fn()
      .mockResolvedValue({ id, report: { baseline: {}, selected: {} } }),
    cancel: jest.fn().mockResolvedValue({ id, status: 'CANCELLED' }),
  };
  const models = {
    acceptTrainingRun: jest.fn().mockResolvedValue({ id, status: 'DRAFT' }),
  };
  const input = {
    calculatorVersionId: randomUUID(),
    baseModelVersionId: randomUUID(),
    config: {
      consensusThreshold: 0.75,
      seed: 42,
      splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 20 },
      ordinal: {
        businessOrderConfirmed: true,
        decisionOptionIds: [randomUUID(), randomUUID()],
      },
    },
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [RateLimitModule],
      controllers: [TrainingController],
      providers: [
        AccessTokenGuard,
        ClinicianGuard,
        {
          provide: CognitoService,
          useValue: { verifyAccessToken: async (sub: string) => ({ sub }) },
        },
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: async ({ where }: { where: { sub: string } }) => ({
                id: actorId,
                role: where.sub === 'clinician' ? 'CLINICIAN' : 'PUBLIC',
              }),
            },
          },
        },
        { provide: TrainingService, useValue: service },
        { provide: CalculatorManagementService, useValue: models },
      ],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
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
  });
  afterAll(async () => {
    await app?.close();
  });
  const call = (
    method: 'GET' | 'POST',
    path = '',
    token = 'clinician',
    payload?: object,
  ) =>
    app.inject({
      method,
      url: '/api/v1/training-runs' + path,
      headers: token ? { authorization: 'Bearer ' + token } : {},
      ...(payload ? { payload } : {}),
    });
  it.each([
    ['POST', ''],
    ['POST', '/preview'],
    ['GET', ''],
    ['GET', '/' + id],
    ['POST', '/' + id + '/cancel'],
    ['POST', '/' + id + '/accept'],
  ] as const)('%s %s requires a clinician', async (method, path) => {
    expect((await call(method, path, '')).statusCode).toBe(401);
    expect((await call(method, path, 'public')).statusCode).toBe(403);
    expect(
      (
        await call(
          method,
          path,
          'clinician',
          method === 'POST' && (!path || path === '/preview')
            ? input
            : undefined,
        )
      ).statusCode,
    ).toBe(method === 'POST' && !path ? 202 : 200);
  });
  it('passes the internal authenticated user ID and existing dataset DTO', async () => {
    const res = await call('POST', '', 'clinician', input);
    expect(res.statusCode).toBe(202);
    expect(service.createRun).toHaveBeenLastCalledWith(input, actorId);
    expect(
      (await call('POST', '/preview', 'clinician', input)).statusCode,
    ).toBe(200);
    expect(service.preview).toHaveBeenLastCalledWith(input, actorId);
    expect(models.acceptTrainingRun).toHaveBeenCalledWith(id, actorId);
  });
  it.each([
    { ...input, requestedById: actorId },
    { ...input, baseModelVersionId: 'bad' },
    { ...input, config: { ...input.config, consensusThreshold: 0.1 } },
  ])('rejects invalid creation body', async (body) => {
    expect((await call('POST', '', 'clinician', body)).statusCode).toBe(400);
    expect((await call('POST', '/preview', 'clinician', body)).statusCode).toBe(
      400,
    );
  });
  it.each([
    '?page=0',
    '?pageSize=101',
    '?status=READY',
    '?sortBy=config',
    '?sortOrder=invalid',
    '?calculatorId=bad',
    '?from=bad',
  ])('rejects query %s', async (path) => {
    expect((await call('GET', path)).statusCode).toBe(400);
  });
  it('validates UUID paths', async () => {
    expect((await call('GET', '/bad')).statusCode).toBe(400);
  });
});

describe('Training list read boundary', () => {
  it('uses a summary select, filters, stable sorting and repeatable pagination', async () => {
    const tx = {
      trainingRun: {
        count: jest.fn().mockResolvedValue(3),
        findMany: jest.fn().mockResolvedValue([{ id: 'summary' }]),
      },
    };
    const prisma = { $transaction: jest.fn(async (fn) => fn(tx)) };
    const service = new TrainingService(
      prisma as unknown as PrismaService,
      new ConfigService(),
      {} as TrainingDispatcher,
      new TrainingEventsService(),
      {} as NotificationsService,
    );
    const q = Object.assign(new TrainingListQueryDto(), {
      calculatorId: randomUUID(),
      calculatorVersionId: randomUUID(),
      baseModelVersionId: randomUUID(),
      status: 'SUCCEEDED',
      from: '2026-12-01',
      to: '2026-12-13',
      page: 2,
      pageSize: 2,
      sortBy: 'status',
      sortOrder: 'asc',
    });
    expect(await service.list(q)).toEqual({
      items: [{ id: 'summary' }],
      total: 3,
      page: 2,
      pageSize: 2,
      totalPages: 2,
    });
    const args = tx.trainingRun.findMany.mock.calls[0][0];
    expect(args).toMatchObject({
      skip: 2,
      take: 2,
      orderBy: [{ status: 'asc' }, { id: 'asc' }],
      where: {
        status: 'SUCCEEDED',
        baseModelVersionId: q.baseModelVersionId,
        createdAt: { gte: new Date('2026-12-01'), lt: new Date('2026-12-14') },
        baseModelVersion: {
          calculatorVersionId: q.calculatorVersionId,
          calculatorVersion: { calculatorId: q.calculatorId },
        },
      },
    });
    for (const field of [
      'datasetSnapshot',
      'samples',
      'report',
      'proposedFormula',
    ])
      expect(args.select).not.toHaveProperty(field);
    await expect(
      service.list(
        Object.assign(new TrainingListQueryDto(), { from: '2026-02-30' }),
      ),
    ).rejects.toThrow('calendar date');
    await expect(
      service.list(
        Object.assign(new TrainingListQueryDto(), {
          from: '2026-12-13',
          to: '2026-12-01',
        }),
      ),
    ).rejects.toThrow('from');
  });
});
