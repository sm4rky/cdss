import {
  BadRequestException,
  Injectable,
  Logger,
  type OnModuleInit,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { PushTransport } from '@/push/push-transport';
import { notificationUrl } from '@/push/push-validation';

function failure(error: unknown) {
  const value = error as {
    statusCode?: unknown;
    headers?: Record<string, unknown>;
  } | null;
  const status =
    typeof value?.statusCode === 'number' ? value.statusCode : undefined;
  const retryAfter = value?.headers?.['retry-after'];
  const seconds =
    typeof retryAfter === 'string' && /^\d+$/.test(retryAfter)
      ? Number(retryAfter)
      : NaN;
  const date = typeof retryAfter === 'string' ? Date.parse(retryAfter) : NaN;
  const delay = Number.isFinite(seconds)
    ? seconds * 1000
    : Number.isFinite(date)
      ? date - Date.now()
      : 0;
  return { status, delay: Math.max(0, Math.min(delay, 2_147_483_647)) };
}

@Injectable()
export class PushDispatcher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PushDispatcher.name);
  private timer?: NodeJS.Timeout;
  private work?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly transport: PushTransport,
  ) {}

  onModuleInit() {
    if (!this.transport.settings.enabled) return;
    this.timer = setInterval(() => this.kick(), this.transport.settings.pollMs);
    this.timer.unref();
    this.kick();
  }

  kick(): void {
    if (this.stopping || this.work || !this.transport.settings.enabled) return;
    this.work = this.dispatchDue()
      .catch(() => {
        this.logger.warn('Push dispatch deferred; database unavailable.');
      })
      .finally(() => {
        this.work = undefined;
      });
  }

  async dispatchDue(): Promise<void> {
    if (!this.transport.settings.enabled || this.stopping) return;
    const max = this.transport.settings.maxAttempts;
    await this.prisma.$executeRaw`
      UPDATE push_deliveries SET status = 'FAILED'
      WHERE status = 'PENDING' AND attempt_count >= ${max} AND next_attempt_at <= NOW()`;
    for (let i = 0; i < 20 && !this.stopping; i++) {
      // next_attempt_at is a reservation while sending, then durable retry time on failure.
      const [claim] = await this.prisma.$queryRaw<
        { id: string; attempt: number }[]
      >`
        WITH due AS (
          SELECT id FROM push_deliveries
          WHERE status = 'PENDING' AND attempt_count < ${max} AND next_attempt_at <= NOW()
          ORDER BY next_attempt_at, created_at, id FOR UPDATE SKIP LOCKED LIMIT 1
        )
        UPDATE push_deliveries p SET attempt_count = p.attempt_count + 1,
          next_attempt_at = NOW() + INTERVAL '60 seconds'
        FROM due WHERE p.id = due.id RETURNING p.id, p.attempt_count AS attempt`;
      if (!claim) break;
      await this.deliver(claim.id, claim.attempt);
    }
  }

  private async deliver(id: string, attempt: number) {
    const delivery = await this.prisma.pushDelivery.findUnique({
      where: { id },
      include: { notification: true, pushSubscription: true },
    });
    if (
      !delivery ||
      delivery.status !== 'PENDING' ||
      delivery.attemptCount !== attempt
    )
      return;
    const where = { id, attemptCount: attempt, status: 'PENDING' as const };
    const subscription = delivery.pushSubscription;
    try {
      if (delivery.notification.userId !== subscription.userId)
        throw new BadRequestException('Notification recipient mismatch.');
      const data = delivery.notification.data as { url?: unknown } | null;
      const url = notificationUrl(
        typeof data?.url === 'string' ? data.url : '/',
      );
      await this.transport.send(subscription, {
        notificationId: delivery.notificationId,
        title: delivery.notification.title,
        body: delivery.notification.body,
        url,
      });
      await this.prisma.pushDelivery.updateMany({
        where,
        data: { status: 'SENT', sentAt: new Date() },
      });
    } catch (error) {
      const { status, delay } = failure(error);
      const expired = status === 404 || status === 410;
      const retry =
        !(error instanceof BadRequestException) &&
        (!status || status === 408 || status === 429 || status >= 500) &&
        attempt < this.transport.settings.maxAttempts;
      const backoff = Math.min(30000 * 2 ** (attempt - 1), 3600000);
      const updated = await this.prisma.pushDelivery.updateMany({
        where,
        data: {
          status: retry ? 'PENDING' : 'FAILED',
          nextAttemptAt: new Date(Date.now() + Math.max(backoff, delay)),
        },
      });
      if (expired && updated.count) {
        // Guard key rotation between send and provider response. FK cascades remove its deliveries.
        await this.prisma.pushSubscription.deleteMany({
          where: {
            id: subscription.id,
            userId: subscription.userId,
            endpoint: subscription.endpoint,
            p256dh: subscription.p256dh,
            auth: subscription.auth,
          },
        });
      }
      // Do not log provider errors: they can contain endpoints, keys and payloads.
      this.logger.warn({
        event: 'push_delivery_failed',
        deliveryId: id,
        attempt,
        statusCode: status ?? null,
        retry,
      });
    }
  }

  async onApplicationShutdown() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.work;
  }
}
