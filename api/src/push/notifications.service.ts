import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { notificationUrl } from '@/push/push-validation';
import type { PaginationDto } from '@/calculators/pagination.dto';

const notificationSelect = {
  id: true,
  type: true,
  title: true,
  body: true,
  data: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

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

  private async actor(sub: string) {
    const user = await this.prisma.user.findUnique({
      where: { sub },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user.id;
  }

  async list(sub: string, query: PaginationDto) {
    const userId = await this.actor(sub);
    return this.prisma.$transaction(
      async (tx) => {
        const where = { userId };
        const total = await tx.notification.count({ where });
        const items = await tx.notification.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: notificationSelect,
        });
        return {
          items,
          total,
          page: query.page,
          pageSize: query.pageSize,
          totalPages: Math.ceil(total / query.pageSize),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async markRead(sub: string, id: string) {
    const userId = await this.actor(sub);
    return this.prisma.$transaction(async (tx) => {
      await tx.notification.updateMany({
        where: { id, userId, readAt: null },
        data: { readAt: new Date() },
      });
      const notification = await tx.notification.findFirst({
        where: { id, userId },
        select: notificationSelect,
      });
      if (!notification) throw new NotFoundException('Notification not found.');
      return notification;
    });
  }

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
