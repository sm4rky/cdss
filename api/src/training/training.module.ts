import { ApplicationCacheModule } from '@/cache/cache.module';
import { AuthModule } from '@/auth/auth.module';
import { PushModule } from '@/push/push.module';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { TrainingController } from '@/training/training.controller';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@/prisma/prisma.module';
import { InternalTrainingController } from '@/training/internal-training.controller';
import { TrainingService } from '@/training/training.service';
import { TrainingWorkerGuard } from '@/training/training-worker.guard';
import { RabbitmqModule } from '@/rabbitmq/rabbitmq.module';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { TrainingEventsService } from '@/training/training-events.service';
import {
  TrainingEventsController,
  TrainingEventsGuard,
} from '@/training/training-events.controller';

@Module({
  imports: [
    ApplicationCacheModule,
    AuthModule,
    CalculatorsModule,
    PrismaModule,
    ConfigModule,
    RabbitmqModule,
    PushModule,
  ],
  controllers: [
    TrainingController,
    TrainingEventsController,
    InternalTrainingController,
  ],
  providers: [
    TrainingService,
    TrainingWorkerGuard,
    TrainingDispatcher,
    TrainingEventsService,
    TrainingEventsGuard,
  ],
  exports: [TrainingService],
})
export class TrainingModule {}
