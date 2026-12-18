import { ApplicationCacheModule } from '@/cache/cache.module';
import { AuthModule } from '@/auth/auth.module';
import { CalculatorManagementService } from '@/calculators/calculator-management.service';
import { CalculatorManagementController } from '@/calculators/calculator-management.controller';
import { Module } from '@nestjs/common';
import { PrismaModule } from '@/prisma/prisma.module';
import { CalculatorsController } from '@/calculators/calculators.controller';
import { CalculatorsService } from '@/calculators/calculators.service';

@Module({
  imports: [ApplicationCacheModule, PrismaModule, AuthModule],
  controllers: [CalculatorsController, CalculatorManagementController],
  exports: [CalculatorManagementService],
  providers: [CalculatorsService, CalculatorManagementService],
})
export class CalculatorsModule {}
