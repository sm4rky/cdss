import { validateEnvironment } from '@/config/environment';
import { HealthModule } from '@/health/health.module';
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { AssessmentsModule } from '@/assessments/assessments.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@/prisma/prisma.module';
import { AuthModule } from '@/auth/auth.module';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { RabbitmqModule } from '@/rabbitmq/rabbitmq.module';
import { TrainingModule } from '@/training/training.module';
import { PushModule } from '@/push/push.module';
import { ApplicationCacheModule } from '@/cache/cache.module';

@Module({
  imports: [
    RateLimitModule,
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    PrismaModule,
    HealthModule,
    ApplicationCacheModule,
    AuthModule,
    CalculatorsModule,
    AssessmentsModule,
    RabbitmqModule,
    TrainingModule,
    PushModule,
  ],
})
export class AppModule {}
