import { BadRequestException, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { notificationUrl } from '@/push/push-validation';

export type NewNotification = {
  userId: string;
  type: string;
  title: string;
  body: string;
  url: string;
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  // Internal callers can enqueue within their domain transaction; no network I/O here.
  async create(input: NewNotification, tx?: Prisma.TransactionClient) {
    if (
      !isUUID(input.userId) ||
      !input.type.trim() ||
      input.type.length > 80 ||
      !input.title.trim() ||
      input.title.length > 120 ||
      !input.body.trim() ||
      input.body.length > 400
    )
      throw new BadRequestException('Invalid notification.');
    const url = notificationUrl(input.url);
    const write = async (db: Prisma.TransactionClient) => {
      // Prevent unregister from deleting a selected subscription before its delivery is inserted.
      const subscriptions = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM push_subscriptions WHERE user_id = ${input.userId}::uuid
        ORDER BY id FOR KEY SHARE`;
      return db.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          data: { url },
          pushDeliveries: {
            create: subscriptions.map((s) => ({ pushSubscriptionId: s.id })),
          },
        },
      });
    };
    return tx ? write(tx) : this.prisma.$transaction(write);
  }
}
