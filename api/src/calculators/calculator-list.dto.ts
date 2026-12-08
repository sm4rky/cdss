import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto, type PaginatedDto } from '@/calculators/pagination.dto';
import type { CalculatorResponseDto } from '@/calculators/management-response.dto';

export enum PublicationFilter {
  ALL = 'all',
  PUBLISHED = 'published',
  UNPUBLISHED = 'unpublished',
}
export class CalculatorListQueryDto extends PaginationDto {
  @IsEnum({ NAME: 'name', UPDATED_AT: 'updatedAt' })
  sortBy: 'name' | 'updatedAt' = 'name';

  @IsEnum({ ASC: 'asc', DESC: 'desc' })
  sortOrder: 'asc' | 'desc' = 'asc';

  @IsEnum(PublicationFilter)
  publication: PublicationFilter = PublicationFilter.ALL;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(200)
  search?: string;
}
export interface CalculatorListResponseDto extends PaginatedDto<CalculatorResponseDto> {
  counts: { all: number; published: number; unpublished: number };
}
