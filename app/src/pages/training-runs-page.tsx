import { NewTrainingDialog } from "@/components/training/new-training-dialog";
import { useSearchParams } from "react-router-dom";
import {
  parseTrainingListQuery,
  trainingListSearch,
} from "@/lib/training-list-query";
import { TrainingRunsTable } from "@/components/training/training-runs-table";
import { Button } from "@/components/ui/button";
import { useTrainingEvents } from "@/hooks/use-training-events";
export function TrainingRunsPage() {
  const [params, setParams] = useSearchParams();
  const parsed = parseTrainingListQuery(params);
  useTrainingEvents(parsed.success);
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Training runs
          </h1>
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
            Review training progress and proposed scoring models.
          </p>
        </div>
        <NewTrainingDialog />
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
