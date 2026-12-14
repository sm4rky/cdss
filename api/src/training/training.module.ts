import { AuthModule } from '@/auth/auth.module';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { TrainingController } from './training.controller';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@/prisma/prisma.module';
import { InternalTrainingController } from '@/training/internal-training.controller';
import { TrainingService } from '@/training/training.service';
import { TrainingWorkerGuard } from '@/training/training-worker.guard';
import { RabbitmqModule } from '@/rabbitmq/rabbitmq.module';
import { TrainingDispatcher } from '@/training/training-dispatcher';

@Module({
  imports: [
    AuthModule,
    CalculatorsModule,
    PrismaModule,
    ConfigModule,
    RabbitmqModule,
  ],
  controllers: [TrainingController, InternalTrainingController],
  providers: [TrainingService, TrainingWorkerGuard, TrainingDispatcher],
  exports: [TrainingService],
})
export class TrainingModule {}
