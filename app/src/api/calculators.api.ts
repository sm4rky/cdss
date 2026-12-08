import { apiClient } from '@/api/api-client';
import {
  publicCalculatorsSchema,
  type PublicCalculator,
} from '@/schemas/calculator.schema';

export async function getPublicCalculators(
  signal?: AbortSignal,
): Promise<PublicCalculator[]> {
  const response = await apiClient.get<unknown>('/calculators/public', {
    signal,
  });
  return publicCalculatorsSchema.parse(response.data);
}
