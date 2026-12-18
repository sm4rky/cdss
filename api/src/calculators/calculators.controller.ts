import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { CalculatorsService } from '@/calculators/calculators.service';
import type { PublicCalculatorDto } from '@/calculators/public-calculator.dto';

@Controller('calculators')
@UseGuards(RateLimitGuard)
export class CalculatorsController {
  constructor(private readonly calculatorsService: CalculatorsService) {}

  @Get('public')
  getPublicCalculators(): Promise<PublicCalculatorDto[]> {
    return this.calculatorsService.getPublicCalculators();
  }
}
