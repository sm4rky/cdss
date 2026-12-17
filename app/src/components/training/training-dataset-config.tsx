import type { UseFormReturn } from "react-hook-form";
import type { TrainingDatasetValues } from "@/components/training/training-dataset-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
export function TrainingDatasetConfig({
  form,
  errors,
  onChange,
}: {
  form: UseFormReturn<TrainingDatasetValues>;
  errors: Record<string, string>;
  onChange: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {(["from", "to"] as const).map((field) => (
          <div key={field} className="space-y-2">
            <Label htmlFor={`training-${field}`}>
              {field === "from" ? "From (UTC)" : "To (UTC)"}
            </Label>
            <Input
              id={`training-${field}`}
              type="date"
              {...form.register(field, { onChange })}
              aria-invalid={!!errors[field]}
              aria-describedby={
                errors[field] ? `training-${field}-error` : undefined
              }
            />
            {errors[field] && (
              <p
                id={`training-${field}-error`}
                role="alert"
                className="text-xs text-destructive"
              >
                {errors[field]}
              </p>
            )}
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <Label htmlFor="training-consensusPercent">
          Required clinician agreement (%)
        </Label>
        <Input
          id="training-consensusPercent"
          type="number"
          min={50}
          max={100}
          step="any"
          {...form.register("consensusPercent", {
            valueAsNumber: true,
            onChange,
          })}
          aria-invalid={!!errors.consensusPercent}
          aria-describedby={
            errors.consensusPercent
              ? "training-consensusPercent-error"
              : undefined
          }
        />
        {errors.consensusPercent && (
          <p
            id="training-consensusPercent-error"
            role="alert"
            className="text-xs text-destructive"
          >
            {errors.consensusPercent}
          </p>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {(["TRAIN", "VALIDATION", "TEST"] as const).map((split) => (
          <div key={split} className="space-y-2">
            <Label htmlFor={`training-${split}`}>
              {split === "TRAIN"
                ? "Train (%)"
                : split === "VALIDATION"
                  ? "Validation (%)"
                  : "Test (%)"}
            </Label>
            <Input
              id={`training-${split}`}
              type="number"
              min={1}
              max={98}
              step={1}
              {...form.register(split, {
                valueAsNumber: true,
                onChange,
              })}
              aria-invalid={!!errors[split] || !!errors.splits}
              aria-describedby={
                errors[split]
                  ? `training-${split}-error`
                  : errors.splits
                    ? "training-split-error"
                    : undefined
              }
            />
            {errors[split] && (
              <p
                role="alert"
                id={`training-${split}-error`}
                className="text-xs text-destructive"
              >
                {errors[split]}
              </p>
            )}
          </div>
        ))}
      </div>
      {errors.splits && (
        <p
          id="training-split-error"
          role="alert"
          className="text-xs text-destructive"
        >
          {errors.splits}
        </p>
      )}
    </div>
  );
}
