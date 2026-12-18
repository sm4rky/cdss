import { RateLimitGuard } from '@/rate-limit/rate-limit.guard';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { ClinicianGuard, type ClinicianRequest } from '@/auth/clinician.guard';
import { AssessmentsService } from '@/assessments/assessments.service';
import {
  ExecuteAssessmentDto,
  FeedbackDto,
  HistoryQueryDto,
  StatsQueryDto,
} from '@/assessments/assessment.dto';
import { OptionalAccessTokenGuard } from '@/assessments/optional-access-token.guard';
@Controller('calculators/:calculatorId')
@UseGuards(OptionalAccessTokenGuard, RateLimitGuard)
export class AssessmentExecutionController {
  constructor(private readonly service: AssessmentsService) {}
  @Get('assessment-form')
  form(@Param('calculatorId', ParseUUIDPipe) id: string) {
    return this.service.form(id);
  }
  @Post('assessments/preview')
  @HttpCode(200)
  preview(
    @Param('calculatorId', ParseUUIDPipe) id: string,
    @Body() body: ExecuteAssessmentDto,
    @Req() req: Partial<AuthenticatedRequest>,
  ) {
    return this.service.execute(id, body, false, req.auth?.sub);
  }
  @Post('assessments')
  submit(
    @Param('calculatorId', ParseUUIDPipe) id: string,
    @Body() body: ExecuteAssessmentDto,
    @Req() req: Partial<AuthenticatedRequest>,
  ) {
    return this.service.execute(id, body, true, req.auth?.sub);
  }
}
@Controller('assessments')
@UseGuards(AccessTokenGuard, ClinicianGuard, RateLimitGuard)
export class AssessmentsController {
  constructor(private readonly service: AssessmentsService) {}
  @Get() history(@Query() query: HistoryQueryDto) {
    return this.service.history(query);
  }
  @Get('stats') stats(@Query() query: StatsQueryDto) {
    return this.service.stats(query);
  }
  @Get(':assessmentId') detail(
    @Param('assessmentId', ParseUUIDPipe) id: string,
    @Req() req: ClinicianRequest,
  ) {
    return this.service.detail(id, req.actorId);
  }
  @Put(':assessmentId/feedback/me') put(
    @Param('assessmentId', ParseUUIDPipe) id: string,
    @Body() body: FeedbackDto,
    @Req() req: ClinicianRequest,
  ) {
    return this.service.putFeedback(id, req.actorId, body.decisionOptionId);
  }
}
