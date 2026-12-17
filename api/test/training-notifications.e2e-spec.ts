jest.mock('@/rabbitmq/rabbitmq.service', () => ({ RabbitmqService: class {} }));
import { ConfigService } from '@nestjs/config';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';
import { NotificationsService } from '@/push/notifications.service';
import { PushDispatcher } from '@/push/push-dispatcher';
import { PushTransport } from '@/push/push-transport';
import { TrainingService } from '@/training/training.service';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';
import type { WorkerPayload } from '@/training/worker-payload';

describe('Training terminal notifications (disposable PostgreSQL)', () => {
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let service: TrainingService;
  let recovery: TrainingDispatcher;
  let events: TrainingEventsService;
  let changed: jest.SpyInstance;
  let config: ConfigService;
  let actor: string;
  let other: string;
  let calculator: string;
  const marker = randomUUID();
  const fixtureDir = resolve(__dirname, '../../worker/tests/fixtures');
  const snapshot = JSON.parse(
    readFileSync(resolve(fixtureDir, 'ordinal.json'), 'utf8'),
  ) as WorkerPayload;
  const output = JSON.parse(
    readFileSync(resolve(fixtureDir, 'example-result.json'), 'utf8'),
  ) as object;
  const rabbit = { isAvailable: () => false } as RabbitmqService;
  const body = (status: 'SUCCEEDED' | 'FAILED', attempt = 1) =>
    status === 'SUCCEEDED'
      ? { ...output, status, attempt }
      : { status, attempt, errorCode: 'TRAINING_ERROR' };
  const ids = () => [actor, other];

  beforeAll(async () => {
    if (!process.env.TRAINING_TEST_DATABASE_URL)
      throw new Error(
        'Set TRAINING_TEST_DATABASE_URL to a migrated disposable PostgreSQL database.',
      );
    config = new ConfigService({
      DATABASE_URL: process.env.TRAINING_TEST_DATABASE_URL,
      PUSH_ENABLED: 'false',
      RABBITMQ_ENABLED: 'false',
    });
    prisma = new PrismaService(config);
    await prisma.$connect();
    notifications = new NotificationsService(prisma);
    events = new TrainingEventsService();
    changed = jest.spyOn(events, 'statusChanged');
    recovery = new TrainingDispatcher(
      prisma,
      rabbit,
      config,
      events,
      notifications,
    );
    service = new TrainingService(
      prisma,
      config,
      recovery,
      events,
      notifications,
    );
    actor = (
      await prisma.user.create({
        data: { sub: marker + '-actor', role: 'CLINICIAN' },
      })
    ).id;
    other = (
      await prisma.user.create({
        data: { sub: marker + '-other', role: 'CLINICIAN' },
      })
    ).id;
    calculator = (
      await prisma.calculator.create({
        data: { name: marker, createdBy: actor, updatedBy: actor },
      })
    ).id;
    await prisma.calculatorVersion.create({
      data: {
        id: snapshot.questionnaireVersionId,
        calculatorId: calculator,
        version: 1,
        status: 'READY',
        createdBy: actor,
        updatedBy: actor,
      },
    });
    await prisma.modelVersion.create({
      data: {
        id: snapshot.baseModel.modelVersionId,
        calculatorVersionId: snapshot.questionnaireVersionId,
        version: 1,
        status: 'READY',
        source: 'MANUAL',
        createdBy: actor,
        updatedBy: actor,
      },
    });
  });

  beforeEach(async () => {
    changed.mockClear();
    for (const userId of [actor, actor, other]) {
      const key = createECDH('prime256v1');
      key.generateKeys();
      await prisma.pushSubscription.create({
        data: {
          userId,
          endpoint: 'https://fcm.googleapis.com/fcm/send/' + randomUUID(),
          p256dh: key.getPublicKey().toString('base64url'),
          auth: randomBytes(16).toString('base64url'),
        },
      });
    }
  });
  afterEach(async () => {
    await prisma.notification.deleteMany({ where: { userId: { in: ids() } } });
    await prisma.pushSubscription.deleteMany({
      where: { userId: { in: ids() } },
    });
    await prisma.trainingRun.deleteMany({
      where: { baseModelVersionId: snapshot.baseModel.modelVersionId },
    });
  });
  afterAll(async () => {
    if (!prisma) return;
    try {
      if (calculator) {
        await prisma.modelVersion.deleteMany({
          where: { calculatorVersionId: snapshot.questionnaireVersionId },
        });
        await prisma.calculatorVersion.delete({
          where: { id: snapshot.questionnaireVersionId },
        });
        await prisma.calculator.delete({ where: { id: calculator } });
      }
      await prisma.user.deleteMany({ where: { sub: { startsWith: marker } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  function run(
    overrides: Partial<Prisma.TrainingRunUncheckedCreateInput> = {},
  ) {
    return prisma.trainingRun.create({
      data: {
        baseModelVersionId: snapshot.baseModel.modelVersionId,
        requestedById: actor,
        status: 'RUNNING',
        config: {},
        attemptCount: 1,
        datasetSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        datasetFrozenAt: new Date(),
        leaseExpiresAt: new Date(Date.now() + 60000),
        ...overrides,
      },
    });
  }

  it.each(['SUCCEEDED', 'FAILED'] as const)(
    'creates one %s notification for the requester across concurrent and repeated callbacks',
    async (status) => {
      const r = await run();
      const results = await Promise.all(
        Array.from({ length: 5 }, () => service.result(r.id, body(status))),
      );
      expect(results.filter((v) => !v.alreadyCompleted)).toHaveLength(1);
      const rows = await prisma.notification.findMany({
        include: { pushDeliveries: { include: { pushSubscription: true } } },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        userId: actor,
        type: `TRAINING_${status}`,
        title: `Training ${r.id.slice(0, 8)} ${status === 'SUCCEEDED' ? 'completed' : 'failed'}`,
        data: { url: `/training/${r.id}` },
      });
      expect(rows[0].body).not.toContain('TRAINING_ERROR');
      expect(rows[0].pushDeliveries).toHaveLength(2);
      expect(
        rows[0].pushDeliveries.every(
          (d) =>
            d.pushSubscription.userId === actor &&
            d.status === 'PENDING' &&
            d.attemptCount === 0,
        ),
      ).toBe(true);
      expect(changed).toHaveBeenCalledTimes(1);
      expect(changed).toHaveBeenCalledWith(r.id, status);
      expect((await service.result(r.id, body(status))).alreadyCompleted).toBe(
        true,
      );
      expect(await prisma.notification.count()).toBe(1);
    },
  );

  it('does not notify for cancelled, stale, invalid or expired callbacks', async () => {
    const cancelled = await run();
    await service.cancel(cancelled.id);
    await expect(
      service.result(cancelled.id, body('FAILED')),
    ).rejects.toThrow();
    const stale = await run({ attemptCount: 2 });
    await expect(service.result(stale.id, body('FAILED'))).rejects.toThrow();
    const expired = await run({ leaseExpiresAt: new Date(0) });
    await expect(service.result(expired.id, body('FAILED'))).rejects.toThrow();
    await expect(service.result(stale.id, {})).rejects.toThrow();
    await recovery.dispatchDue();
    expect(await prisma.notification.count()).toBe(0);
    expect(
      await prisma.trainingRun.findUnique({ where: { id: expired.id } }),
    ).toMatchObject({ status: 'QUEUED' });
  });

  it('does not backfill old terminal runs on callback replay', async () => {
    for (const status of ['SUCCEEDED', 'FAILED'] as const) {
      const r = await run({ status });
      expect((await service.result(r.id, body(status))).alreadyCompleted).toBe(
        true,
      );
    }
    expect(await prisma.notification.count()).toBe(0);
  });

  it('notifies once when recovery exhausts attempts, including concurrent recovery and a late callback', async () => {
    const r = await run({ attemptCount: 3, leaseExpiresAt: new Date(0) });
    const another = new TrainingDispatcher(
      prisma,
      rabbit,
      config,
      events,
      notifications,
    );
    await Promise.allSettled([
      recovery.dispatchDue(),
      another.dispatchDue(),
      service.result(r.id, body('FAILED', 3)),
    ]);
    expect(
      await prisma.trainingRun.findUnique({ where: { id: r.id } }),
    ).toMatchObject({
      status: 'FAILED',
      errorCode: 'WORKER_ATTEMPTS_EXHAUSTED',
    });
    expect(await prisma.notification.findMany()).toMatchObject([
      {
        userId: actor,
        type: 'TRAINING_FAILED',
        data: { url: `/training/${r.id}` },
      },
    ]);
    expect(await prisma.notification.count()).toBe(1);
    await recovery.dispatchDue();
    await service.result(r.id, body('FAILED', 3));
    expect(await prisma.notification.count()).toBe(1);
    expect(
      changed.mock.calls.filter(([, status]) => status === 'FAILED'),
    ).toHaveLength(1);
  });

  it('does not notify when recovery only requeues a run or excludes cancelled/active runs', async () => {
    await run({ leaseExpiresAt: new Date(0) });
    await run({ attemptCount: 3 });
    await run({
      status: 'CANCELLED',
      attemptCount: 3,
      leaseExpiresAt: new Date(0),
      cancelRequestedAt: new Date(),
    });
    await recovery.dispatchDue();
    expect(await prisma.notification.count()).toBe(0);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith(expect.any(String), 'QUEUED');
  });

  it('rolls back the result, notification and deliveries together if enqueue fails after writing', async () => {
    const r = await run();
    const create = notifications.create.bind(notifications);
    const broken = jest
      .spyOn(notifications, 'create')
      .mockImplementationOnce(async (input, tx) => {
        await create(input, tx);
        throw new Error('Enqueue failed');
      });
    try {
      await expect(service.result(r.id, body('SUCCEEDED'))).rejects.toThrow(
        'Enqueue failed',
      );
    } finally {
      broken.mockRestore();
    }
    expect(
      await prisma.trainingRun.findUnique({ where: { id: r.id } }),
    ).toMatchObject({
      status: 'RUNNING',
      proposedFormula: null,
      report: null,
      finishedAt: null,
    });
    expect(await prisma.notification.count()).toBe(0);
    expect(await prisma.pushDelivery.count()).toBe(0);
    expect(changed).not.toHaveBeenCalled();
    await service.result(r.id, body('SUCCEEDED'));
    expect(await prisma.notification.count()).toBe(1);
  });

  it('rolls back an exhausted recovery batch if any notification cannot be enqueued', async () => {
    const a = await run({ attemptCount: 3, leaseExpiresAt: new Date(0) });
    const b = await run({ attemptCount: 3, leaseExpiresAt: new Date(0) });
    const create = notifications.create.bind(notifications);
    const broken = jest
      .spyOn(notifications, 'create')
      .mockImplementationOnce(create)
      .mockImplementationOnce(async (input, tx) => {
        await create(input, tx);
        throw new Error('Enqueue failed');
      });
    try {
      await expect(recovery.dispatchDue()).rejects.toThrow('Enqueue failed');
    } finally {
      broken.mockRestore();
    }
    expect(
      await prisma.trainingRun.count({
        where: { id: { in: [a.id, b.id] }, status: 'RUNNING' },
      }),
    ).toBe(2);
    expect(await prisma.notification.count()).toBe(0);
    expect(changed).not.toHaveBeenCalled();
    await recovery.dispatchDue();
    expect(await prisma.notification.count()).toBe(2);
  });

  it('only creates a notification if completion wins a race against cancellation', async () => {
    const r = await run();
    await Promise.allSettled([
      service.result(r.id, body('SUCCEEDED')),
      service.cancel(r.id),
    ]);
    const saved = await prisma.trainingRun.findUniqueOrThrow({
      where: { id: r.id },
    });
    expect(['SUCCEEDED', 'CANCELLED']).toContain(saved.status);
    expect(await prisma.notification.count()).toBe(
      saved.status === 'SUCCEEDED' ? 1 : 0,
    );
  });

  it('retains successful training when provider delivery fails; sends only generic text and the run link', async () => {
    const r = await run();
    await service.result(r.id, body('SUCCEEDED'));
    const key = createECDH('prime256v1');
    key.generateKeys();
    const transport = new PushTransport(
      new ConfigService({
        PUSH_ENABLED: 'true',
        VAPID_SUBJECT: 'mailto:admin@example.com',
        VAPID_PUBLIC_KEY: key.getPublicKey().toString('base64url'),
        VAPID_PRIVATE_KEY: key.getPrivateKey().toString('base64url'),
      }),
    );
    const sender = jest
      .spyOn(transport, 'send')
      .mockRejectedValue(
        Object.assign(new Error('Provider unavailable'), { statusCode: 503 }),
      );
    await new PushDispatcher(prisma, transport).dispatchDue();
    expect(sender).toHaveBeenCalledTimes(2);
    expect(sender.mock.calls[0][1]).toMatchObject({
      title: `Training ${r.id.slice(0, 8)} completed`,
      body: 'Your training results are ready.',
      url: `/training/${r.id}`,
    });
    expect(
      await prisma.trainingRun.findUnique({ where: { id: r.id } }),
    ).toMatchObject({ status: 'SUCCEEDED' });
    expect(
      await prisma.pushDelivery.count({
        where: { status: 'PENDING', attemptCount: 1 },
      }),
    ).toBe(2);
    sender.mockRestore();
  });

  it('retains the notification when the requester has no subscribed devices', async () => {
    await prisma.pushSubscription.deleteMany({ where: { userId: actor } });
    const r = await run();
    await service.result(r.id, body('SUCCEEDED'));
    expect(await prisma.notification.count({ where: { userId: actor } })).toBe(
      1,
    );
    expect(await prisma.pushDelivery.count()).toBe(0);
  });
});
