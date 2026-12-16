jest.mock('@/rabbitmq/rabbitmq.service', () => ({ RabbitmqService: class {} }));
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/prisma/prisma.service';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';
import type { Prisma, TrainingStatus } from '@/generated/prisma/client';

describe('Recovery status events', () => {
  function setup() {
    const prisma = {
      trainingRun: {
        updateManyAndReturn: jest.fn<
          Promise<{ id: string; status: TrainingStatus }[]>,
          [Prisma.TrainingRunUpdateManyAndReturnArgs]
        >(),
      },
    };
    const events = new TrainingEventsService();
    const changed = jest.spyOn(events, 'statusChanged');
    const dispatcher = new TrainingDispatcher(
      prisma as unknown as PrismaService,
      { isAvailable: () => false } as RabbitmqService,
      new ConfigService(),
      events,
    );
    return { prisma, dispatcher, changed };
  }
  it('publishes only IDs returned by committed conditional updates, even if RabbitMQ is unavailable', async () => {
    const { prisma, dispatcher, changed } = setup();
    prisma.trainingRun.updateManyAndReturn
      .mockResolvedValueOnce([{ id: 'exhausted', status: 'FAILED' }])
      .mockImplementationOnce(() => {
        expect(changed).toHaveBeenCalledWith('exhausted', 'FAILED');
        expect(changed).not.toHaveBeenCalledWith('retry', 'QUEUED');
        return Promise.resolve([{ id: 'retry', status: 'QUEUED' }]);
      });
    await dispatcher.dispatchDue();
    expect(changed.mock.calls).toEqual([
      ['exhausted', 'FAILED'],
      ['retry', 'QUEUED'],
    ]);
    for (const [args] of prisma.trainingRun.updateManyAndReturn.mock.calls) {
      expect(args.where).toMatchObject({
        status: 'RUNNING',
        cancelRequestedAt: null,
      });
      expect(args.select).toEqual({ id: true, status: true });
    }
  });
  it('publishes nothing for cancelled/completed rows excluded by the update or a failed write', async () => {
    const { prisma, dispatcher, changed } = setup();
    prisma.trainingRun.updateManyAndReturn.mockResolvedValue([]);
    await dispatcher.dispatchDue();
    expect(changed).not.toHaveBeenCalled();
    prisma.trainingRun.updateManyAndReturn.mockRejectedValueOnce(
      new Error('Write failed'),
    );
    await expect(dispatcher.dispatchDue()).rejects.toThrow('Write failed');
    expect(changed).not.toHaveBeenCalled();
  });
});
