import { Module } from '@nestjs/common';
import { ApplicationCacheModule } from '@/cache/cache.module';
import { AuthModule } from '@/auth/auth.module';
import { PrismaModule } from '@/prisma/prisma.module';
import { AssessmentsService } from '@/assessments/assessments.service';
import {
  AssessmentExecutionController,
  AssessmentsController,
} from '@/assessments/assessments.controller';
import { OptionalAccessTokenGuard } from '@/assessments/optional-access-token.guard';
@Module({
  imports: [AuthModule, PrismaModule, ApplicationCacheModule],
  controllers: [AssessmentExecutionController, AssessmentsController],
  providers: [AssessmentsService, OptionalAccessTokenGuard],
})
export class AssessmentsModule {}
