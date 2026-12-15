import type { ComponentProps } from "react";
import type { Badge } from "@/components/ui/badge";
import type { TrainingStatus } from "@/schemas/training.schema";

export const trainingStatuses: Record<
  TrainingStatus,
  { label: string; variant: ComponentProps<typeof Badge>["variant"] }
> = {
  QUEUED: { label: "Queued", variant: "secondary" },
  RUNNING: { label: "Running", variant: "default" },
  SUCCEEDED: { label: "Succeeded", variant: "success" },
  FAILED: { label: "Failed", variant: "destructive" },
  CANCELLED: { label: "Cancelled", variant: "secondary" },
};
