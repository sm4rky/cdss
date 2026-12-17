import { Type, plainToInstance } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
  validateSync,
} from 'class-validator';
import { BadRequestException } from '@nestjs/common';

export class OrdinalOrderDto {
  @Equals(true) businessOrderConfirmed!: boolean;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  decisionOptionIds!: string[];
}

export class SplitPercentagesDto {
  @IsInt() @Min(1) @Max(98) TRAIN!: number;
  @IsInt() @Min(1) @Max(98) VALIDATION!: number;
  @IsInt() @Min(1) @Max(98) TEST!: number;
}

// Dataset preparation config, not solver config. Python step 1 has fixed solver settings.
export class TrainingConfigDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  sourceModelVersionIds?: string[];
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.5)
  @Max(1)
  consensusThreshold!: number;
  @IsInt() @Min(0) @Max(4294967295) seed!: number;
  @ValidateNested()
  @Type(() => SplitPercentagesDto)
  splitPercentages!: SplitPercentagesDto;
  @ValidateNested()
  @Type(() => OrdinalOrderDto)
  ordinal!: OrdinalOrderDto;
}

export class CreateTrainingRunDto {
  @IsUUID() calculatorVersionId!: string;
  @IsUUID() baseModelVersionId!: string;
  @ValidateNested()
  @Type(() => TrainingConfigDto)
  config!: TrainingConfigDto;
}

// Service callers get the same strict validation as future HTTP callers.
export function validatedRequest(input: CreateTrainingRunDto) {
  const request = plainToInstance(CreateTrainingRunDto, input);
  if (
    !request?.config?.splitPercentages ||
    !request.config.ordinal ||
    validateSync(request, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    }).length
  )
    throw new BadRequestException('Invalid training request/config.');
  const split = request.config.splitPercentages;
  if (split.TRAIN + split.VALIDATION + split.TEST !== 100)
    throw new BadRequestException('splitPercentages must sum to 100.');
  return request;
}
