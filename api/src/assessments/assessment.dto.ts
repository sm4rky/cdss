import { Type } from 'class-transformer';
import {
  Allow,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Matches,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '@/calculators/pagination.dto';
export class AnswerDto {
  @IsUUID() questionId!: string;
  @Allow() value!: unknown;
}
export class ExecuteAssessmentDto {
  @IsUUID() modelVersionId!: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnswerDto)
  answers!: AnswerDto[];
}
export class FeedbackDto {
  @IsUUID() decisionOptionId!: string;
}
export class StatsQueryDto {
  @IsOptional() @IsUUID() calculatorId?: string;
  @IsOptional() @IsUUID() calculatorVersionId?: string;
  @IsOptional() @IsUUID() modelVersionId?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
}
export class HistoryQueryDto extends PaginationDto {
  @IsOptional() @IsUUID() calculatorId?: string;
  @IsOptional() @IsUUID() calculatorVersionId?: string;
  @IsOptional() @IsUUID() modelVersionId?: string;
  @IsOptional() @IsUUID() decisionOptionId?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsString() @MaxLength(200) search?: string;
  @IsOptional() @IsIn(['true', 'false']) hasFeedback?: string;
  @IsIn(['createdAt', 'score']) sortBy: 'createdAt' | 'score' = 'createdAt';
  @IsIn(['asc', 'desc']) sortDirection: 'asc' | 'desc' = 'desc';
}
