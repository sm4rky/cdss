import type { TrainingStatus } from "@/schemas/training.schema";

export const trainingStatuses: Record<
  TrainingStatus,
  { label: string; color: string }
> = {
  QUEUED: { label: "Queued", color: "bg-muted text-muted-foreground" },
  RUNNING: { label: "Running", color: "bg-primary/10 text-primary" },
  SUCCEEDED: {
    label: "Succeeded",
    color:
      "bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-400",
  },
  FAILED: { label: "Failed", color: "bg-destructive/10 text-destructive" },
  CANCELLED: { label: "Cancelled", color: "bg-muted text-muted-foreground" },
};
