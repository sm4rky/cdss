import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { QuestionType, ScoringMethod } from '@/generated/prisma/enums';

export class NameDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  name!: string;
}
export class CreateVersionDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  sourceVersionId?: string;
}
export class CreateModelDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  sourceModelVersionId?: string;
}
export class PublicationDto {
  @ValidateIf((_, value) => value !== null) @IsUUID() modelVersionId!:
    string | null;
}
export class OptionDto {
  @ValidateIf((_, value) => value !== undefined) @IsUUID() id?: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  label!: string;
  @IsInt() @Min(1) @Max(2147483647) position!: number;
}
export class QuestionDto {
  @ValidateIf((_, value) => value !== undefined) @IsUUID() id?: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  prompt!: string;
  @IsEnum(QuestionType) type!: QuestionType;
  @IsInt() @Min(1) @Max(2147483647) position!: number;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  options!: OptionDto[];
}
export class QuestionnaireDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions!: QuestionDto[];
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  decisionOptions!: OptionDto[];
}
// Decimal inputs are strings; scale and precision are checked before PostgreSQL can round them.
export class OptionRuleDto {
  @IsUUID() questionOptionId!: string;
  @IsString() @Matches(/^\d{1,12}(\.\d{1,6})?$/) weight!: string;
}
export class QuestionRuleDto {
  @IsUUID() questionId!: string;
  @IsString() @Matches(/^\d{1,3}(\.\d{1,2})?$/) weight!: string;
  @IsEnum(ScoringMethod) scoringMethod!: ScoringMethod;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OptionRuleDto)
  optionRules!: OptionRuleDto[];
}
export class DecisionRuleDto {
  @IsUUID() decisionOptionId!: string;
  @IsString() @Matches(/^\d{1,3}(\.\d{1,4})?$/) minScore!: string;
}
export class ScoringDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionRuleDto)
  questionRules!: QuestionRuleDto[];
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DecisionRuleDto)
  decisionRules!: DecisionRuleDto[];
}
