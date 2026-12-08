import { useQuery } from '@tanstack/react-query';
import { getPublicCalculators } from '@/api/calculators.api';

export function usePublicCalculators() {
  return useQuery({
    queryKey: ['calculators', 'public'],
    queryFn: ({ signal }) => getPublicCalculators(signal),
    retry: false,
  });
}
