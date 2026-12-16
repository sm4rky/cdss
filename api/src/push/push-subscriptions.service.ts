import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { PushTransport } from '@/push/push-transport';
import type { RegisterPushSubscriptionDto } from '@/push/push.dto';
import {
  validateEndpoint,
  validateSubscriptionKeys,
} from '@/push/push-validation';

@Injectable()
export class PushSubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transport: PushTransport,
  ) {}

  private async actor(sub: string) {
    const user = await this.prisma.user.findUnique({
      where: { sub },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user.id;
  }

  async config(sub: string) {
    await this.actor(sub);
    return {
      enabled: this.transport.settings.enabled,
      publicKey: this.transport.settings.enabled
        ? this.transport.settings.vapid.publicKey
        : null,
    };
  }

  async register(sub: string, body: RegisterPushSubscriptionDto) {
    const userId = await this.actor(sub);
    if (!this.transport.settings.enabled)
      throw new ServiceUnavailableException('Push notifications are disabled.');
    validateEndpoint(body.endpoint);
    validateSubscriptionKeys(body.keys.p256dh, body.keys.auth);
    const existing = await this.prisma.pushSubscription.findUnique({
      where: { endpoint: body.endpoint },
      select: { id: true, userId: true, createdAt: true },
    });
    if (existing) return this.refresh(userId, body, existing);
    try {
      return await this.prisma.pushSubscription.create({
        data: {
          userId,
          endpoint: body.endpoint,
          p256dh: body.keys.p256dh,
          auth: body.keys.auth,
        },
        select: { id: true, createdAt: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const concurrent = await this.prisma.pushSubscription.findUnique({
          where: { endpoint: body.endpoint },
          select: { id: true, userId: true, createdAt: true },
        });
        if (concurrent) return this.refresh(userId, body, concurrent);
        throw new ConflictException('Subscription changed. Try again.');
      }
      throw error;
    }
  }

  private async refresh(
    userId: string,
    body: RegisterPushSubscriptionDto,
    existing: { id: string; userId: string; createdAt: Date },
  ) {
    if (existing.userId !== userId)
      throw new ConflictException(
        'This subscription is already registered. Unsubscribe this browser before registering it again.',
      );
    const updated = await this.prisma.pushSubscription.updateMany({
      where: { id: existing.id, userId },
      data: { p256dh: body.keys.p256dh, auth: body.keys.auth },
    });
    if (!updated.count)
      throw new ConflictException('Subscription changed. Try again.');
    return { id: existing.id, createdAt: existing.createdAt };
  }

  async unregister(sub: string, endpoint: string): Promise<void> {
    const userId = await this.actor(sub);
    validateEndpoint(endpoint);
    await this.prisma.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
  }
}
