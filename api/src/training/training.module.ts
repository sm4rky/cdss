import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@/prisma/prisma.module';
import { InternalTrainingController } from '@/training/internal-training.controller';
import { TrainingService } from '@/training/training.service';
import { TrainingWorkerGuard } from '@/training/training-worker.guard';

@Module({
  imports: [PrismaModule, ConfigModule],
  controllers: [InternalTrainingController],
  providers: [TrainingService, TrainingWorkerGuard],
  exports: [TrainingService],
})
export class TrainingModule {}
