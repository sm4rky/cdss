import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import { CalculatorListQueryDto } from '@/calculators/calculator-list.dto';
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
} from '@nestjs/common';
import { IsUUID } from 'class-validator';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { ClinicianGuard } from '@/auth/clinician.guard';
import type { ClinicianRequest } from '@/auth/clinician.guard';
import { CalculatorManagementService } from '@/calculators/calculator-management.service';
import {
  NameDto,
  CreateVersionDto,
  CreateModelDto,
  PublicationDto,
  QuestionnaireDto,
  ScoringDto,
} from '@/calculators/management.dto';
class CalculatorPath {
  @IsUUID() calculatorId!: string;
}
class VersionPath extends CalculatorPath {
  @IsUUID() calculatorVersionId!: string;
}
class ModelPath extends VersionPath {
  @IsUUID() modelVersionId!: string;
}

@Controller('calculators')
@UseGuards(AccessTokenGuard, ClinicianGuard, RateLimitGuard)
export class CalculatorManagementController {
  constructor(private readonly service: CalculatorManagementService) {}
  @Get() list(@Query() pagination: CalculatorListQueryDto) {
    return this.service.list(pagination);
  }
  @Post() create(@Body() body: NameDto, @Req() r: ClinicianRequest) {
    return this.service.create(body.name, r.actorId);
  }
  @Get(':calculatorId') get(@Param() p: CalculatorPath) {
    return this.service.get(p.calculatorId);
  }
  @Patch(':calculatorId') rename(
    @Param() p: CalculatorPath,
    @Body() body: NameDto,
    @Req() r: ClinicianRequest,
  ) {
    return this.service.rename(p.calculatorId, body.name, r.actorId);
  }
  @Post(':calculatorId/versions') createVersion(
    @Param() p: CalculatorPath,
    @Body() body: CreateVersionDto,
    @Req() r: ClinicianRequest,
  ) {
    return this.service.createVersion(
      p.calculatorId,
      body.sourceVersionId,
      r.actorId,
    );
  }
  @Get(':calculatorId/versions/:calculatorVersionId') version(
    @Param() p: VersionPath,
  ) {
    return this.service.getVersion(p.calculatorId, p.calculatorVersionId);
  }
  @Put(':calculatorId/versions/:calculatorVersionId/questionnaire')
  questionnaire(
    @Param() p: VersionPath,
    @Body() body: QuestionnaireDto,
    @Req() r: ClinicianRequest,
  ) {
    return this.service.saveQuestionnaire(
      p.calculatorId,
      p.calculatorVersionId,
      body,
      r.actorId,
    );
  }
  @Post(':calculatorId/versions/:calculatorVersionId/confirm')
  @HttpCode(200)
  confirmVersion(@Param() p: VersionPath, @Req() r: ClinicianRequest) {
    return this.service.confirmVersion(
      p.calculatorId,
      p.calculatorVersionId,
      r.actorId,
    );
  }
  @Post(':calculatorId/versions/:calculatorVersionId/models') createModel(
    @Param() p: VersionPath,
    @Body() body: CreateModelDto,
    @Req() r: ClinicianRequest,
  ) {
    return this.service.createModel(
      p.calculatorId,
      p.calculatorVersionId,
      body.sourceModelVersionId,
      r.actorId,
    );
  }
  @Get(':calculatorId/versions/:calculatorVersionId/models/:modelVersionId')
  model(@Param() p: ModelPath) {
    return this.service.getModel(
      p.calculatorId,
      p.calculatorVersionId,
      p.modelVersionId,
    );
  }
  @Put(
    ':calculatorId/versions/:calculatorVersionId/models/:modelVersionId/scoring',
  )
  scoring(
    @Param() p: ModelPath,
    @Body() body: ScoringDto,
    @Req() r: ClinicianRequest,
  ) {
    return this.service.saveScoring(
      p.calculatorId,
      p.calculatorVersionId,
      p.modelVersionId,
      body,
      r.actorId,
    );
  }
  @Post(
    ':calculatorId/versions/:calculatorVersionId/models/:modelVersionId/confirm',
  )
  @HttpCode(200)
  confirmModel(@Param() p: ModelPath, @Req() r: ClinicianRequest) {
    return this.service.confirmModel(
      p.calculatorId,
      p.calculatorVersionId,
      p.modelVersionId,
      r.actorId,
    );
  }
  @Put(':calculatorId/publication') publish(
    @Param() p: CalculatorPath,
    @Body() body: PublicationDto,
    @Req() r: ClinicianRequest,
  ) {
    return this.service.publish(p.calculatorId, body.modelVersionId, r.actorId);
  }
}
