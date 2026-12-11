import { useState } from 'react';
import {
  assessmentListQuerySchema,
  type AssessmentListQuery,
} from '@/schemas/assessment.schema';
import {
  fixedAssessmentFilters,
  type HistoryScopeFilters,
} from '@/lib/assessment-history-query';
import { AssessmentHistoryTable } from '@/components/assessments/assessment-history-table';

// Week and page scope are fixed by Statistics; only the remaining filters are editable.
export function AssessmentStatisticsHistory({
  fixed: context,
}: {
  fixed: HistoryScopeFilters;
}) {
  const fixed = fixedAssessmentFilters({ fixed: context });
  const [query, setQuery] = useState<AssessmentListQuery>({});
  const weekChanged = query.from !== fixed.from || query.to !== fixed.to;
  return (
    <AssessmentHistoryTable
      query={assessmentListQuerySchema.parse({
        ...query,
        ...fixed,
        page: weekChanged ? 1 : query.page,
      })}
      onChange={(next) => setQuery({ ...next, ...fixed })}
      filterOptions={{ fixed }}
    />
  );
}
