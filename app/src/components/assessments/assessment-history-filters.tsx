import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  useCalculator,
  useCalculatorFilterOptions,
  useQuestionnaire,
} from '@/hooks/use-calculator-management';
import {
  assessmentListQuerySchema,
  type AssessmentListQuery,
} from '@/schemas/assessment.schema';
import {
  assessmentFilterCount,
  editableAssessmentFilters,
  fixedAssessmentFilters,
  isAssessmentFilterVisible,
  type AssessmentFilterOptions,
  type HistoryScopeFilters,
} from '@/lib/assessment-history-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
interface Choice {
  value: string;
  label: string;
}
function FilterSelect({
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
  items: Choice[];
  disabled?: boolean;
  onChange: (value?: string) => void;
}) {
  const choices = [
    { value: 'all', label: `All ${label.toLowerCase()}s` },
    ...items,
  ];
  // A deep-linked filter may not be present on the currently loaded options page.
  if (value && !items.some((item) => item.value === value))
    choices.push({ value, label: 'Selected ' + label.toLowerCase() });
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        items={choices}
        value={value ?? 'all'}
        disabled={disabled}
        onValueChange={(value) =>
          onChange(!value || value === 'all' ? undefined : value)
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
  onApply,
  onClose,
  options,
}: {
  query: AssessmentListQuery;
  onApply: (filters: HistoryScopeFilters) => void;
  onClose: () => void;
  options: AssessmentFilterOptions;
}) {
  const fixed = fixedAssessmentFilters(options);
  const [draft, setDraft] = useState<HistoryScopeFilters>({
    calculatorId: query.calculatorId,
    calculatorVersionId: query.calculatorVersionId,
    modelVersionId: query.modelVersionId,
    decisionOptionId: query.decisionOptionId,
    from: query.from,
    to: query.to,
    hasFeedback: query.hasFeedback,
  });
  const [error, setError] = useState<string | null>(null);
  const visible = (key: keyof HistoryScopeFilters) =>
    isAssessmentFilterVisible(key, options);
  const calculators = useCalculatorFilterOptions(visible('calculatorId'));
  const selectedCalculator = useCalculator(
    visible('calculatorVersionId') ? (draft.calculatorId ?? '') : '',
  );
  const questionnaire = useQuestionnaire(
    visible('modelVersionId') || visible('decisionOptionId')
      ? (draft.calculatorId ?? '')
      : '',
    visible('modelVersionId') || visible('decisionOptionId')
      ? (draft.calculatorVersionId ?? '')
      : '',
  );
  const calculatorRows = [
    ...new Map(
      (calculators.data?.pages.flatMap((page) => page.items) ?? []).map((c) => [
        c.id,
        c,
      ]),
    ).values(),
  ];
  if (
    selectedCalculator.data &&
    !calculatorRows.some((c) => c.id === selectedCalculator.data.id)
  )
    calculatorRows.push(selectedCalculator.data);
  const versions = (selectedCalculator.data?.versions ?? []).filter(
    (version) => version.status === 'READY',
  );
  const models = (questionnaire.data?.modelVersions ?? []).filter(
    (model) => model.status === 'READY',
  );
  const decisions = questionnaire.data?.decisionOptions ?? [];
  const failed =
    (visible('calculatorId') && calculators.isError) ||
    selectedCalculator.isError ||
    questionnaire.isError;
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = assessmentListQuerySchema.safeParse({
          ...draft,
          ...fixed,
        });
        if (!parsed.success) {
          setError(
            parsed.error.issues.some(
              (i) => i.path[0] === 'from' || i.path[0] === 'to',
            )
              ? 'Enter valid UTC dates with From on or before To.'
              : 'One of the selected filters is invalid.',
          );
          return;
        }
        onApply({ ...draft, ...fixed });
        onClose();
      }}
    >
      <PopoverTitle className="font-medium">Filter</PopoverTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        {visible('hasFeedback') && (
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="assessment-filter-feedback">Feedback</Label>
            <Select
              value={draft.hasFeedback ?? 'all'}
              items={[
                { value: 'all', label: 'All' },
                { value: 'true', label: 'With feedback' },
                { value: 'false', label: 'Without feedback' },
              ]}
              onValueChange={(value) =>
                setDraft((p) => ({
                  ...p,
                  hasFeedback:
                    value === 'true' || value === 'false' ? value : undefined,
                }))
              }
            >
              <SelectTrigger id="assessment-filter-feedback" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="true">With feedback</SelectItem>
                <SelectItem value="false">Without feedback</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        {visible('calculatorId') && (
          <FilterSelect
            id="assessment-filter-calculator"
            label="Calculator"
            value={draft.calculatorId}
            items={calculatorRows.map((c) => ({ value: c.id, label: c.name }))}
            disabled={calculators.isPending}
            onChange={(value) =>
              setDraft((p) => ({
                ...p,
                calculatorId: value,
                calculatorVersionId: undefined,
                modelVersionId: undefined,
                decisionOptionId: undefined,
              }))
            }
          />
        )}
        {visible('calculatorVersionId') && (
          <FilterSelect
            id="assessment-filter-questionnaire"
            label="Questionnaire version"
            value={draft.calculatorVersionId}
            items={versions.map((v) => ({
              value: v.id,
              label: `v${v.version}`,
            }))}
            disabled={!draft.calculatorId || selectedCalculator.isPending}
            onChange={(value) =>
              setDraft((p) => ({
                ...p,
                calculatorVersionId: value,
                modelVersionId: undefined,
                decisionOptionId: undefined,
              }))
            }
          />
        )}
        {visible('modelVersionId') && (
          <FilterSelect
            id="assessment-filter-model"
            label="Model"
            value={draft.modelVersionId}
            items={models.map((m) => ({
              value: m.id,
              label: `v${m.version}`,
            }))}
            disabled={
              !draft.calculatorId ||
              !draft.calculatorVersionId ||
              questionnaire.isPending
            }
            onChange={(value) =>
              setDraft((p) => ({ ...p, modelVersionId: value }))
            }
          />
        )}
        {visible('decisionOptionId') && (
          <FilterSelect
            id="assessment-filter-decision"
            label="Decision"
            value={draft.decisionOptionId}
            items={[...decisions]
              .sort((a, b) => a.position - b.position)
              .map((d) => ({ value: d.id, label: d.label }))}
            disabled={
              !draft.calculatorId ||
              !draft.calculatorVersionId ||
              questionnaire.isPending
            }
            onChange={(value) =>
              setDraft((p) => ({ ...p, decisionOptionId: value }))
            }
          />
        )}
        {visible('from') && (
          <div className="grid gap-2">
            <Label htmlFor="assessment-filter-from">From (UTC)</Label>
            <Input
              id="assessment-filter-from"
              type="date"
              value={draft.from ?? ''}
              max={draft.to}
              onChange={(e) =>
                setDraft((p) => ({ ...p, from: e.target.value || undefined }))
              }
            />
          </div>
        )}
        {visible('to') && (
          <div className="grid gap-2">
            <Label htmlFor="assessment-filter-to">To (UTC)</Label>
            <Input
              id="assessment-filter-to"
              type="date"
              value={draft.to ?? ''}
              min={draft.from}
              onChange={(e) =>
                setDraft((p) => ({ ...p, to: e.target.value || undefined }))
              }
            />
          </div>
        )}
      </div>
      {visible('calculatorId') &&
        (calculators.hasNextPage || calculators.isFetchNextPageError) && (
          <Button
            type="button"
            variant="link"
            className="h-auto px-0 text-xs"
            disabled={calculators.isFetchingNextPage}
            onClick={() => void calculators.fetchNextPage()}
          >
            {calculators.isFetchingNextPage
              ? 'Loading calculators...'
              : calculators.isFetchNextPageError
                ? 'Retry loading more calculators'
                : 'Load more calculators'}
          </Button>
        )}
      {failed && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Some filter options could not be loaded.</p>
          <Button
            type="button"
            variant="outline"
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
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setDraft(fixed);
            setError(null);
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
export function AssessmentHistoryFilters({
  query,
  onApply,
  options = {},
}: {
  query: AssessmentListQuery;
  onApply: (filters: HistoryScopeFilters) => void;
  options?: AssessmentFilterOptions;
}) {
  const [open, setOpen] = useState(false);
  const count = assessmentFilterCount(
    editableAssessmentFilters(query, options),
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" className="mb-3" />}>
        <SlidersHorizontal className="size-4" strokeWidth={1.5} aria-hidden />
        Filters{count ? ` (${count})` : ''}
      </PopoverTrigger>
      <PopoverContent className="w-[560px] p-4 sm:p-5">
        {open && (
          <FilterForm
            key={JSON.stringify(query)}
            query={query}
            onApply={onApply}
            options={options}
            onClose={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
