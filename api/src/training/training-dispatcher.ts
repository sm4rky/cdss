import {
  Injectable,
  Logger,
  OnModuleInit,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';
import { trainingConfig } from '@/training/training.config';
import {
  TrainingEventsService,
  trainingNotification,
} from '@/training/training-events.service';
import { NotificationsService } from '@/push/notifications.service';

@Injectable()
export class TrainingDispatcher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(TrainingDispatcher.name);
  private readonly settings;
  private timer?: NodeJS.Timeout;
  private work?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbit: RabbitmqService,
    config: ConfigService,
    private readonly events: TrainingEventsService,
    private readonly notifications: NotificationsService,
  ) {
    this.settings = trainingConfig(config);
  }

  onModuleInit() {
    if (!this.settings.enabled) return;
    this.timer = setInterval(() => this.kick(), this.settings.pollMs);
    this.timer.unref();
    this.kick();
  }

  kick(): void {
    if (!this.settings.enabled || this.stopping || this.work) return;
    this.work = this.dispatchDue()
      .catch(() => {
        this.logger.warn(
          'Training dispatch deferred; database or broker unavailable',
        );
      })
      .finally(() => {
        this.work = undefined;
      });
  }

  async dispatchDue(): Promise<void> {
    const now = new Date();
    const expired = {
      status: 'RUNNING' as const,
      cancelRequestedAt: null,
      OR: [{ leaseExpiresAt: { lte: now } }, { leaseExpiresAt: null }],
    };
    const failed = await this.prisma.$transaction(async (tx) => {
      const failed = await tx.trainingRun.updateManyAndReturn({
        where: { ...expired, attemptCount: { gte: this.settings.maxAttempts } },
        data: {
          status: 'FAILED',
          finishedAt: now,
          errorCode: 'WORKER_ATTEMPTS_EXHAUSTED',
          leaseExpiresAt: null,
        },
        select: { id: true, status: true, requestedById: true },
      });
      for (const run of failed)
        await this.notifications.create(
          trainingNotification({ ...run, status: 'FAILED' }),
          tx,
        );
      return failed;
    });
    for (const run of failed) this.events.statusChanged(run.id, run.status);
    const requeued = await this.prisma.trainingRun.updateManyAndReturn({
      where: { ...expired, attemptCount: { lt: this.settings.maxAttempts } },
      data: { status: 'QUEUED', leaseExpiresAt: null },
      select: { id: true, status: true },
    });
    for (const run of requeued) this.events.statusChanged(run.id, run.status);
    if (!this.rabbit.isAvailable()) return;
    await this.rabbit.ensureTrainingQueue(this.settings.queue);
    const due = {
      status: 'QUEUED' as const,
      cancelRequestedAt: null,
      datasetSnapshot: { not: Prisma.DbNull },
      datasetFrozenAt: { not: null },
      OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
    };
    const rows = await this.prisma.trainingRun.findMany({
      where: due,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 100,
      select: { id: true },
    });
    for (const { id } of rows) {
      if (this.stopping) break;
      // A QUEUED lease is a durable dispatch reservation/backoff, not a worker claim.
      const reserved = await this.prisma.trainingRun.updateMany({
        where: { ...due, id },
        data: {
          leaseExpiresAt: new Date(Date.now() + this.settings.redeliveryMs),
        },
      });
      if (!reserved.count) continue;
      try {
        await this.rabbit.publish({ trainingRunId: id }, 'training.run');
      } catch {
        this.logger.warn(
          'Training publication unconfirmed; durable retry pending',
        );
      }
    }
  }

  async onApplicationShutdown() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.work;
  }
}
