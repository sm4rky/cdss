import type { TrainingPreview } from "@/schemas/training.schema";
import { getCalculatorApiError } from "@/lib/calculator-api-error";
import { Button } from "@/components/ui/button";
export function TrainingDatasetStatus({
  visible,
  valid,
  updating,
  data,
  error,
  onRetry,
}: {
  visible: boolean;
  valid: boolean;
  updating: boolean;
  data?: TrainingPreview;
  error: unknown;
  onRetry: () => void;
}) {
  if (!visible) return null;
  return (
    <div aria-live="polite" aria-busy={updating} className="text-sm">
      {!valid ? (
        <p role="status" className="text-muted-foreground">
          Not eligible for training
        </p>
      ) : updating ? (
        <p role="status" className="text-muted-foreground">
          Checking samples...
        </p>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <p className="text-destructive">
            {getCalculatorApiError(error).messages.join(" ")}
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : data ? (
        <p
          role="status"
          className={
            data.canTrain ? "text-foreground" : "text-muted-foreground"
          }
        >
          <span className="font-medium tabular-nums">
            {data.eligibleSampleCount.toLocaleString("en-US")}
          </span>{" "}
          {data.eligibleSampleCount === 1
            ? "eligible sample"
            : "eligible samples"}
          {!data.canTrain && " — not enough samples to start training"}
        </p>
      ) : null}
    </div>
  );
}
