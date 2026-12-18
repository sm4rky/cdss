import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { ClinicianGuard, type ClinicianRequest } from '@/auth/clinician.guard';
import { CalculatorManagementService } from '@/calculators/calculator-management.service';
import { CreateTrainingRunDto } from '@/training/training.dto';
import {
  TrainingListQueryDto,
  TrainingPathDto,
} from '@/training/training-list.dto';
import { TrainingService } from '@/training/training.service';
@Controller('training-runs')
@UseGuards(AccessTokenGuard, ClinicianGuard, RateLimitGuard)
export class TrainingController {
  constructor(
    private readonly service: TrainingService,
    private readonly models: CalculatorManagementService,
  ) {}
  @Post()
  @HttpCode(202)
  create(@Body() body: CreateTrainingRunDto, @Req() req: ClinicianRequest) {
    return this.service.createRun(body, req.actorId);
  }
  @Post('preview')
  @HttpCode(200)
  preview(@Body() body: CreateTrainingRunDto, @Req() req: ClinicianRequest) {
    return this.service.preview(body, req.actorId);
  }
  @Get() list(@Query() q: TrainingListQueryDto) {
    return this.service.list(q);
  }
  @Get(':id') detail(@Param() p: TrainingPathDto) {
    return this.service.detail(p.id);
  }
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param() p: TrainingPathDto) {
    return this.service.cancel(p.id);
  }
  @Post(':id/accept')
  @HttpCode(200)
  accept(@Param() p: TrainingPathDto, @Req() req: ClinicianRequest) {
    return this.models.acceptTrainingRun(p.id, req.actorId);
  }
}
