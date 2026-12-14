import { SlidersHorizontal } from "lucide-react";
import { trainingFilterCount } from "@/lib/training-list-query";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useState } from "react";
import {
  useCalculator,
  useQuestionnaire,
  useCalculatorFilterOptions,
} from "@/hooks/use-calculator-management";
import {
  trainingListQuerySchema,
  trainingStatusSchema,
  type TrainingListQuery,
  type TrainingStatus,
} from "@/schemas/training.schema";
import { trainingStatuses } from "@/components/training/training-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
type Props = {
  query: TrainingListQuery;
  onChange: (query: TrainingListQuery) => void;
};
function VersionFilter({
  id,
  label,
  value,
  items,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value?: string;
  items: { value: string; label: string }[];
  disabled: boolean;
  onChange: (value?: string) => void;
}) {
  const choices = [{ value: "all", label: "All" }, ...items];
  if (value && !items.some((item) => item.value === value))
    choices.push({ value, label: "Selected " + label.toLowerCase() });
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        items={choices}
        value={value ?? "all"}
        disabled={disabled}
        onValueChange={(value) =>
          onChange(!value || value === "all" ? undefined : value)
        }
      >
        <SelectTrigger id={id} className="w-full">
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
    </div>
  );
}
function FilterForm({
  query,
  onChange,
  onClose,
}: Props & { onClose: () => void }) {
  const calculators = useCalculatorFilterOptions();
  const [draft, setDraft] = useState(query);
  const [error, setError] = useState("");
  const selectedCalculator = useCalculator(draft.calculatorId ?? "");
  const questionnaire = useQuestionnaire(
    draft.calculatorId ?? "",
    draft.calculatorVersionId ?? "",
  );
  const versions = (selectedCalculator.data?.versions ?? []).filter(
    (v) => v.status === "READY",
  );
  const models = (questionnaire.data?.modelVersions ?? []).filter(
    (m) => m.status === "READY",
  );
  const optionsFailed =
    calculators.isError || selectedCalculator.isError || questionnaire.isError;
  const options = [
    { value: "all", label: "All calculators" },
    ...(calculators.data?.pages.flatMap((page) => page.items) ?? []).map(
      (c) => ({ value: c.id, label: c.name }),
    ),
  ];
  if (
    selectedCalculator.data &&
    !options.some((c) => c.value === selectedCalculator.data.id)
  )
    options.push({
      value: selectedCalculator.data.id,
      label: selectedCalculator.data.name,
    });
  if (
    draft.calculatorId &&
    !options.some((c) => c.value === draft.calculatorId)
  )
    options.push({
      value: draft.calculatorId,
      label: `Calculator ${draft.calculatorId.slice(0, 8)}`,
    });
  const statusOptions = [
    { value: "all", label: "All statuses" },
    ...trainingStatusSchema.options.map((value) => ({
      value,
      label: trainingStatuses[value].label,
    })),
  ];
  return (
    <form
      aria-label="Training filters"
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = trainingListQuerySchema.safeParse({
          ...draft,
          page: 1,
          pageSize: query.pageSize,
          sortBy: query.sortBy,
          sortOrder: query.sortOrder,
        });
        if (!parsed.success) {
          setError("Enter valid dates with From on or before To.");
          return;
        }
        setError("");
        onChange(parsed.data);
        onClose();
      }}
    >
      <PopoverTitle className="font-medium">Filter</PopoverTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="training-calculator">Calculator</Label>
          <Select
            items={options}
            value={draft.calculatorId ?? "all"}
            onValueChange={(value) =>
              setDraft((p) => ({
                ...p,
                calculatorId: !value || value === "all" ? undefined : value,
                calculatorVersionId: undefined,
                baseModelVersionId: undefined,
              }))
            }
          >
            <SelectTrigger id="training-calculator" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="training-status">Status</Label>
          <Select
            items={statusOptions}
            value={draft.status ?? "all"}
            onValueChange={(value) =>
              setDraft((p) => ({
                ...p,
                status: trainingStatusSchema.safeParse(value).success
                  ? (value as TrainingStatus)
                  : undefined,
              }))
            }
          >
            <SelectTrigger id="training-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <VersionFilter
          id="training-questionnaire"
          label="Questionnaire version"
          value={draft.calculatorVersionId}
          items={versions.map((v) => ({ value: v.id, label: `v${v.version}` }))}
          disabled={!draft.calculatorId || selectedCalculator.isPending}
          onChange={(value) =>
            setDraft((p) => ({
              ...p,
              calculatorVersionId: value,
              baseModelVersionId: undefined,
            }))
          }
        />
        <VersionFilter
          id="training-base-model"
          label="Base model"
          value={draft.baseModelVersionId}
          items={models.map((m) => ({ value: m.id, label: `v${m.version}` }))}
          disabled={
            !draft.calculatorId ||
            !draft.calculatorVersionId ||
            questionnaire.isPending
          }
          onChange={(value) =>
            setDraft((p) => ({ ...p, baseModelVersionId: value }))
          }
        />
        <div className="grid gap-2">
          <Label htmlFor="training-from">From (UTC)</Label>
          <Input
            id="training-from"
            type="date"
            value={draft.from ?? ""}
            onChange={(event) =>
              setDraft((p) => ({ ...p, from: event.target.value || undefined }))
            }
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="training-to">To (UTC)</Label>
          <Input
            id="training-to"
            type="date"
            value={draft.to ?? ""}
            onChange={(event) =>
              setDraft((p) => ({ ...p, to: event.target.value || undefined }))
            }
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {calculators.hasNextPage && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={calculators.isFetchingNextPage}
          onClick={() => void calculators.fetchNextPage()}
        >
          Load more calculators
        </Button>
      )}
      {optionsFailed && (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>Some filter options could not be loaded.</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              if (calculators.isError) void calculators.refetch();
              if (selectedCalculator.isError) void selectedCalculator.refetch();
              if (questionnaire.isError) void questionnaire.refetch();
            }}
          >
            Retry options
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setDraft({
              page: 1,
              pageSize: query.pageSize,
              sortBy: query.sortBy,
              sortOrder: query.sortOrder,
            });
            setError("");
          }}
        >
          Reset
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Apply</Button>
      </div>
    </form>
  );
}

export function TrainingRunsFilters({ query, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const count = trainingFilterCount(query);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" className="mb-3" />}>
        <SlidersHorizontal className="size-4" strokeWidth={1.5} aria-hidden />
        Filters{count ? ` (${count})` : ""}
      </PopoverTrigger>
      <PopoverContent className="w-[560px] p-4 sm:p-5">
        {open && (
          <FilterForm
            key={JSON.stringify(query)}
            query={query}
            onChange={onChange}
            onClose={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
