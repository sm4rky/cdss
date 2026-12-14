import { IsEnum, IsIn, Matches, IsOptional, IsUUID } from 'class-validator';
import { PaginationDto } from '@/calculators/pagination.dto';
import { TrainingStatus } from '@/generated/prisma/client';
export class TrainingListQueryDto extends PaginationDto {
  @IsOptional() @IsUUID() calculatorId?: string;
  @IsOptional() @IsUUID() calculatorVersionId?: string;
  @IsOptional() @IsUUID() baseModelVersionId?: string;
  @IsOptional() @IsEnum(TrainingStatus) status?: TrainingStatus;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsIn(['createdAt', 'updatedAt', 'status']) sortBy:
    'createdAt' | 'updatedAt' | 'status' = 'createdAt';
  @IsIn(['asc', 'desc']) sortOrder: 'asc' | 'desc' = 'desc';
}
export class TrainingPathDto {
  @IsUUID() id!: string;
}
