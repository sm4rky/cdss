import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { TrainingService } from '@/training/training.service';
import { TrainingWorkerGuard } from '@/training/training-worker.guard';

@Controller('internal/training-runs')
@UseGuards(TrainingWorkerGuard)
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
}
