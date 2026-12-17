import { TrainingDatasetConfig } from "@/components/training/training-dataset-config";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  useCalculator,
  useCalculatorFilterOptions,
  useQuestionnaire,
} from "@/hooks/use-calculator-management";
import { useTrainingPreview } from "@/hooks/use-training";
import { getCalculatorApiError } from "@/lib/calculator-api-error";
import type { CreateTrainingRunRequest } from "@/schemas/training.schema";
import {
  parseTrainingDataset,
  trainingDatasetDefaults,
  trainingDatasetErrorFields,
  type TrainingDatasetValues,
} from "@/components/training/training-dataset-form";
import { TrainingDatasetStatus } from "@/components/training/training-dataset-status";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DialogFooter } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
function TrainingChoice({
  id,
  label,
  value,
  items,
  disabled,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  items: { value: string; label: string }[];
  disabled?: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  const choices = [
    { value: "", label: `Choose ${label.toLowerCase()}` },
    ...items,
  ];
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        items={choices}
        value={value}
        disabled={disabled}
        onValueChange={(value) => onChange(value ?? "")}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
export function NewTrainingForm({
  pending,
  onCreate,
  onCancel,
}: {
  pending: boolean;
  onCreate: (request: CreateTrainingRunRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const form = useForm<TrainingDatasetValues>({
    defaultValues: trainingDatasetDefaults,
  });
  const values = {
    ...trainingDatasetDefaults,
    ...useWatch({ control: form.control }),
  };
  const calculators = useCalculatorFilterOptions();
  const calculator = useCalculator(values.calculatorId);
  const questionnaire = useQuestionnaire(
    values.calculatorId,
    values.calculatorVersionId,
  );
  const versions = (calculator.data?.versions ?? []).filter(
    (v) => v.status === "READY",
  );
  const models = (questionnaire.data?.modelVersions ?? []).filter(
    (m) => m.status === "READY",
  );
  const decisions = [...(questionnaire.data?.decisionOptions ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const parsed = parseTrainingDataset(
    values,
    decisions.map((d) => d.id),
  );
  const selectionValid =
    calculator.isSuccess &&
    !calculator.isFetching &&
    questionnaire.isSuccess &&
    !questionnaire.isFetching &&
    questionnaire.data.status === "READY" &&
    versions.some((v) => v.id === values.calculatorVersionId) &&
    models.some((m) => m.id === values.baseModelVersionId) &&
    values.sourceModelVersionIds.length > 0 &&
    values.sourceModelVersionIds.every((id) => models.some((m) => m.id === id));
  const currentKey =
    parsed.success && selectionValid ? JSON.stringify(parsed.data) : null;
  const [revision, setRevision] = useState(0);
  const markChanged = () => {
    setRevision((n) => n + 1);
    form.clearErrors();
    setFailure("");
  };
  const [settled, setSettled] = useState<{
    key: string | null;
    revision: number;
  }>({ key: null, revision: -1 });
  useEffect(() => {
    const timer = setTimeout(
      () => setSettled({ key: currentKey, revision }),
      400,
    );
    return () => clearTimeout(timer);
  }, [currentKey, revision]);
  // Revisions also fence A -> B -> A edits during the same debounce window.
  const activeRequest: CreateTrainingRunRequest | null =
    currentKey && currentKey === settled.key && revision === settled.revision
      ? JSON.parse(currentKey)
      : null;
  const preview = useTrainingPreview(activeRequest);
  const updating =
    !!currentKey && (!activeRequest || preview.isPending || preview.isFetching);
  const canSubmit =
    !!activeRequest &&
    preview.isSuccess &&
    !preview.isFetching &&
    preview.data.canTrain &&
    !pending;
  const submitting = useRef(false);
  const [failure, setFailure] = useState("");
  const errors: Record<string, string> = {};
  if (!parsed.success)
    for (const issue of parsed.error.issues) {
      const path = issue.path.join(".");
      const field =
        trainingDatasetErrorFields[path] ??
        (path === "config.splitPercentages" ? "splits" : undefined);
      if (field) errors[field] = issue.message;
    }
  for (const [field, error] of Object.entries(form.formState.errors))
    if (error.message) errors[field] = error.message;
  function choose(
    field: "calculatorId" | "calculatorVersionId" | "baseModelVersionId",
    value: string,
  ) {
    markChanged();
    form.setValue(field, value, { shouldTouch: true });
    if (field === "calculatorId") form.setValue("calculatorVersionId", "");
    if (field !== "baseModelVersionId") {
      form.setValue("baseModelVersionId", "");
      form.setValue("sourceModelVersionIds", []);
    } else if (value && !form.getValues("sourceModelVersionIds").length) {
      form.setValue("sourceModelVersionIds", [value]);
    }
    setFailure("");
  }
  const optionsFailed =
    calculators.isError || calculator.isError || questionnaire.isError;
  return (
    <form
      className="min-h-0 space-y-4"
      noValidate
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        const latest = parseTrainingDataset(
          form.getValues(),
          decisions.map((d) => d.id),
        );
        if (
          !canSubmit ||
          submitting.current ||
          !latest.success ||
          JSON.stringify(latest.data) !== currentKey
        )
          return;
        submitting.current = true;
        setFailure("");
        void onCreate(latest.data)
          .catch((cause) => {
            const failure = getCalculatorApiError(cause);
            const field = failure.field
              ? trainingDatasetErrorFields[failure.field]
              : undefined;
            if (field)
              form.setError(field, { message: failure.messages.join(" ") });
            else setFailure(failure.messages.join(" "));
            void preview.refetch();
          })
          .finally(() => {
            submitting.current = false;
          });
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <div className="space-y-4">
          <TrainingChoice
            id="new-training-calculator"
            label="Calculator"
            value={values.calculatorId}
            items={(calculators.data?.pages.flatMap((p) => p.items) ?? []).map(
              (c) => ({ value: c.id, label: c.name }),
            )}
            disabled={pending || calculators.isPending}
            onChange={(value) => choose("calculatorId", value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TrainingChoice
              id="new-training-questionnaire"
              error={
                form.formState.touchedFields.calculatorVersionId &&
                errors.calculatorVersionId
                  ? "Choose a Ready questionnaire version."
                  : undefined
              }
              label="Questionnaire version"
              value={values.calculatorVersionId}
              items={versions.map((v) => ({
                value: v.id,
                label: `v${v.version}`,
              }))}
              disabled={pending || !values.calculatorId || calculator.isPending}
              onChange={(value) => choose("calculatorVersionId", value)}
            />
            <TrainingChoice
              id="new-training-model"
              error={
                form.formState.touchedFields.baseModelVersionId &&
                errors.baseModelVersionId
                  ? "Choose a Ready base model."
                  : undefined
              }
              label="Base model"
              value={values.baseModelVersionId}
              items={models.map((m) => ({
                value: m.id,
                label: `v${m.version}`,
              }))}
              disabled={
                pending ||
                !values.calculatorVersionId ||
                questionnaire.isPending
              }
              onChange={(value) => choose("baseModelVersionId", value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-training-source-models">
              Assessment source models
            </Label>
            <Select
              multiple
              items={models.map((m) => ({
                value: m.id,
                label: `v${m.version}`,
              }))}
              value={values.sourceModelVersionIds}
              disabled={
                pending ||
                !values.calculatorVersionId ||
                questionnaire.isPending
              }
              onValueChange={(ids) => {
                markChanged();
                form.setValue("sourceModelVersionIds", ids, {
                  shouldTouch: true,
                });
              }}
            >
              <SelectTrigger
                id="new-training-source-models"
                className="w-full"
                aria-invalid={!!errors.sourceModelVersionIds}
                aria-describedby={
                  errors.sourceModelVersionIds
                    ? "training-source-models-error"
                    : undefined
                }
              >
                <SelectValue>
                  {() =>
                    values.sourceModelVersionIds.length
                      ? models
                          .filter((m) =>
                            values.sourceModelVersionIds.includes(m.id),
                          )
                          .map((m) => `v${m.version}`)
                          .join(", ")
                      : "Choose source models"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {models.map((m) => (
                  <SelectItem
                    key={m.id}
                    value={m.id}
                  >{`v${m.version}`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.sourceModelVersionIds && (
              <p
                id="training-source-models-error"
                role="alert"
                className="text-xs text-destructive"
              >
                Choose at least one Ready source model.
              </p>
            )}
          </div>
          {calculators.hasNextPage && (
            <Button
              type="button"
              variant="link"
              className="h-auto px-0 text-xs"
              disabled={calculators.isFetchingNextPage}
              onClick={() => void calculators.fetchNextPage()}
            >
              Load more calculators
            </Button>
          )}
          {optionsFailed && (
            <div role="alert" className="space-y-2 text-sm">
              <p>Training options could not be loaded.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (calculators.isError) void calculators.refetch();
                  if (calculator.isError) void calculator.refetch();
                  if (questionnaire.isError) void questionnaire.refetch();
                }}
              >
                Retry options
              </Button>
            </div>
          )}
          {values.calculatorId && calculator.isSuccess && !versions.length && (
            <p className="text-sm text-muted-foreground">
              No Ready questionnaire versions are available.
            </p>
          )}
          {values.calculatorVersionId &&
            questionnaire.isSuccess &&
            !models.length && (
              <p className="text-sm text-muted-foreground">
                No Ready base models are available for this questionnaire.
              </p>
            )}
        </div>
        <TrainingDatasetConfig
          form={form}
          errors={errors}
          onChange={markChanged}
        />
      </fieldset>
      <TrainingDatasetStatus
        visible={!!values.calculatorVersionId && !!values.baseModelVersionId}
        valid={!!currentKey}
        updating={updating}
        data={
          activeRequest && !updating && !preview.isError
            ? preview.data
            : undefined
        }
        error={activeRequest && !updating ? preview.error : null}
        onRetry={() => void preview.refetch()}
      />
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <DialogFooter className="border-t pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={!canSubmit}>
          {pending ? "Queuing..." : "Start training"}
        </Button>
      </DialogFooter>
    </form>
  );
}
