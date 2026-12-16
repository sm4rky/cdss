import { Module } from '@nestjs/common';
import { AuthModule } from '@/auth/auth.module';
import { PrismaModule } from '@/prisma/prisma.module';
import { PushController } from '@/push/push.controller';
import { PushTransport } from '@/push/push-transport';
import { PushSubscriptionsService } from '@/push/push-subscriptions.service';
import { NotificationsService } from '@/push/notifications.service';
import { PushDispatcher } from '@/push/push-dispatcher';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [PushController],
  providers: [
    PushTransport,
    PushSubscriptionsService,
    NotificationsService,
    PushDispatcher,
  ],
  exports: [NotificationsService],
})
export class PushModule {}
