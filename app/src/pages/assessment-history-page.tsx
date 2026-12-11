import { useSearchParams } from 'react-router-dom';
import {
  assessmentHistorySearch,
  parseAssessmentHistoryQuery,
} from '@/lib/assessment-history-query';
import { AssessmentHistoryTable } from '@/components/assessments/assessment-history-table';
import { Button } from '@/components/ui/button';
export function AssessmentHistoryPage() {
  const [params, setParams] = useSearchParams();
  const parsed = parseAssessmentHistoryQuery(params);
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Assessment history
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Review submitted assessments, their original results, and clinical
          feedback status.
        </p>
      </header>
      {parsed.success ? (
        <AssessmentHistoryTable
          query={parsed.data}
          onChange={(query) => setParams(assessmentHistorySearch(query))}
        />
      ) : (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-muted-foreground">
            These assessment filters are invalid. Check the dates, identifiers
            and pagination.
          </p>
          <Button variant="outline" onClick={() => setParams({})}>
            Reset filters
          </Button>
        </div>
      )}
    </div>
  );
}
