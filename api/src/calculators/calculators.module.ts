import { Module } from '@nestjs/common';
import { PrismaModule } from '@/prisma/prisma.module';
import { CalculatorsController } from '@/calculators/calculators.controller';
import { CalculatorsService } from '@/calculators/calculators.service';

@Module({
  imports: [PrismaModule],
  controllers: [CalculatorsController],
  providers: [CalculatorsService],
})
export class CalculatorsModule {}
