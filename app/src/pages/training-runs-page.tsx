import { useSearchParams } from "react-router-dom";
import {
  parseTrainingListQuery,
  trainingListSearch,
} from "@/lib/training-list-query";
import { TrainingRunsTable } from "@/components/training/training-runs-table";
import { Button } from "@/components/ui/button";
export function TrainingRunsPage() {
  const [params, setParams] = useSearchParams();
  const parsed = parseTrainingListQuery(params);
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Training runs</h1>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Review training progress and proposed scoring models.
        </p>
      </header>
      {parsed.success ? (
        <TrainingRunsTable
          query={parsed.data}
          onChange={(query) => setParams(trainingListSearch(query))}
        />
      ) : (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-muted-foreground">
            These training filters are invalid. Check the dates, identifiers and
            pagination.
          </p>
          <Button variant="outline" onClick={() => setParams({})}>
            Reset filters
          </Button>
        </div>
      )}
    </div>
  );
}
