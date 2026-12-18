import type { NotificationsService } from '@/push/notifications.service';
import type { Prisma } from '@/generated/prisma/client';
jest.mock('@/training/training-dispatcher', () => ({
  TrainingDispatcher: class {},
}));
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/prisma/prisma.service';
import { TrainingService } from '@/training/training.service';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';

function setup() {
  const run = {
    id: 'run',
    requestedById: 'clinician',
    status: 'RUNNING',
    attemptCount: 1,
    datasetSnapshot: JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../worker/tests/fixtures/ordinal.json'),
        'utf8',
      ),
    ) as unknown,
  };
  const prisma = {
    trainingRun: {
      findUnique: jest.fn().mockResolvedValue(run),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ proposedFormula: null, report: null }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'run', attempt: 1 }]),
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  const notifications = { create: jest.fn().mockResolvedValue(undefined) };
  Object.assign(prisma, {
    $transaction: jest.fn(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(prisma as unknown as Prisma.TransactionClient),
    ),
  });
  const events = new TrainingEventsService();
  const changed = jest.spyOn(events, 'statusChanged');
  const service = new TrainingService(
    prisma as unknown as PrismaService,
    new ConfigService(),
    {} as TrainingDispatcher,
    events,
    notifications as unknown as NotificationsService,
  );
  return { run, prisma, service, changed };
}
describe('Committed training status notifications', () => {
  it('emits RUNNING only after a successful claim', async () => {
    const { prisma, service, changed } = setup();
    let commit!: (rows: { id: string; attempt: number }[]) => void;
    prisma.$queryRaw.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          commit = resolve;
        }),
    );
    const pending = service.claim('run');
    expect(changed).not.toHaveBeenCalled();
    commit([{ id: 'run', attempt: 1 }]);
    await pending;
    expect(changed).toHaveBeenCalledWith('run', 'RUNNING');
    changed.mockClear();
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.claim('run')).rejects.toThrow();
    expect(changed).not.toHaveBeenCalled();
  });

  it('cancel emits once after its update, not on repeat or a completion race', async () => {
    const { prisma, service, changed } = setup();
    let commit!: (value: { count: number }) => void;
    prisma.trainingRun.updateMany.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          commit = resolve;
        }),
    );
    const pending = service.cancel('run');
    expect(changed).not.toHaveBeenCalled();
    commit({ count: 1 });
    await pending;
    expect(changed).toHaveBeenCalledWith('run', 'CANCELLED');
    changed.mockClear();
    prisma.trainingRun.updateMany.mockResolvedValue({ count: 0 });
    await service.cancel('run');
    expect(changed).not.toHaveBeenCalled();
  });

  it.each(['SUCCEEDED', 'FAILED'] as const)(
    'emits %s only after accepting the result',
    async (status) => {
      const { service, changed, prisma } = setup();
      const body: unknown =
        status === 'FAILED'
          ? { attempt: 1, status, errorCode: 'TRAINING_ERROR' }
          : {
              attempt: 1,
              status,
              ...(JSON.parse(
                readFileSync(
                  resolve(
                    __dirname,
                    '../../../worker/tests/fixtures/example-result.json',
                  ),
                  'utf8',
                ),
              ) as object),
            };
      let commit!: (value: { count: number }) => void;
      prisma.trainingRun.updateMany.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            commit = resolve;
          }),
      );
      const pending = service.result('run', body);
      await Promise.resolve();
      expect(changed).not.toHaveBeenCalled();
      commit({ count: 1 });
      await pending;
      expect(changed).toHaveBeenCalledWith('run', status);
    },
  );

  it('ignores repeated callbacks and rejects stale/cancelled results without events', async () => {
    const { service, run, changed, prisma } = setup();
    const body = { attempt: 1, status: 'FAILED', errorCode: 'TRAINING_ERROR' };
    run.status = 'FAILED';
    expect(await service.result('run', body)).toMatchObject({
      alreadyCompleted: true,
    });
    run.status = 'CANCELLED';
    prisma.trainingRun.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.result('run', body)).rejects.toThrow();
    run.status = 'RUNNING';
    run.attemptCount = 2;
    await expect(service.result('run', body)).rejects.toThrow();
    expect(changed).not.toHaveBeenCalled();
  });

  it('does not emit on failed writes, invalid results or lease heartbeats', async () => {
    const { service, prisma, changed } = setup();
    prisma.trainingRun.updateMany.mockRejectedValueOnce(
      new Error('Write failed'),
    );
    await expect(service.cancel('run')).rejects.toThrow('Write failed');
    await expect(service.result('run', {})).rejects.toThrow();
    await service.renewLease('run', 1);
    expect(changed).not.toHaveBeenCalled();
  });
});
