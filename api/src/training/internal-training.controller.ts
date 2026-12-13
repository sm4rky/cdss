import {
  Controller,
  Body,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UseFilters,
} from '@nestjs/common';
import { TrainingService } from '@/training/training.service';
import { TrainingWorkerGuard } from '@/training/training-worker.guard';
import { IsInt, Min, validateSync } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { TrainingInternalFilter } from '@/training/training-internal.filter';

class AttemptDto {
  @IsInt() @Min(1) attempt!: number;
}

@Controller('internal/training-runs')
@UseGuards(TrainingWorkerGuard)
@UseFilters(TrainingInternalFilter)
export class InternalTrainingController {
  constructor(private readonly training: TrainingService) {}

  @Post(':id/claim')
  @HttpCode(200)
  claim(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.training.claim(id);
  }

  @Get(':id/dataset')
  dataset(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.training.dataset(id);
  }

  @Post(':id/lease')
  @HttpCode(200)
  lease(@Param('id', new ParseUUIDPipe()) id: string, @Body() input: unknown) {
    const body = plainToInstance(AttemptDto, input);
    if (
      !body ||
      validateSync(body, { whitelist: true, forbidNonWhitelisted: true }).length
    )
      throw new BadRequestException('Invalid attempt.');
    return this.training.renewLease(id, body.attempt);
  }

  @Post(':id/result')
  @HttpCode(200)
  result(@Param('id', new ParseUUIDPipe()) id: string, @Body() input: unknown) {
    return this.training.result(id, input);
  }
}
