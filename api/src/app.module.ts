import { AssessmentsModule } from '@/assessments/assessments.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@/prisma/prisma.module';
import { AuthModule } from '@/auth/auth.module';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { RabbitmqModule } from '@/rabbitmq/rabbitmq.module';
import { TrainingModule } from '@/training/training.module';
import { PushModule } from '@/push/push.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    AuthModule,
    CalculatorsModule,
    AssessmentsModule,
    RabbitmqModule,
    TrainingModule,
    PushModule,
  ],
})
export class AppModule {}
