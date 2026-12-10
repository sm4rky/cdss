import type { Questionnaire } from '@/schemas/calculator-management.schema';
import {
  canReference,
  displayedPercentages,
  editPercentage,
  editRelative,
  referenceWeight,
  type WeightGroup,
} from '@/components/calculators/relative-weights';
import { WeightGroupControls } from '@/components/calculators/weight-group-controls';
import { FieldError } from '@/components/shared/field-error';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function OptionWeightsEditor({
  question,
  optionGroup,
  optionBaseline,
  errors,
  disabled,
  onOptions,
  onError,
}: {
  question: Questionnaire['questions'][number];
  optionGroup: WeightGroup;
  optionBaseline: WeightGroup;
  errors: Record<string, string>;
  disabled: boolean;
  onOptions: (value: WeightGroup) => void;
  onError: (message: string) => void;
}) {
  const optionPercentages = displayedPercentages(optionGroup);
  const options = [...question.options].sort((a, b) => a.position - b.position);
  const optionItems = options.map((option, index) => ({
    value: option.id,
    label: `Option ${index + 1}: ${option.label}`,
  }));
  function optionReference(id: string) {
    const result = referenceWeight(optionGroup, id);
    if (result.error)
      onError(`Question ${question.position} options: ${result.error}`);
    if (!result.error) onOptions(result.group);
  }
  return (
    <div className="space-y-4 border-l-2 pl-4 sm:pl-6">
      <h4 className="text-sm font-medium">Options</h4>
      <WeightGroupControls
        onError={(message) =>
          onError(`Question ${question.position} options: ${message}`)
        }
        id={`relative-options-${question.id}`}
        label={`Relative option weights for question ${question.position}`}
        group={optionGroup}
        baseline={optionBaseline}
        disabled={disabled}
        onChange={(value) => {
          onOptions(value);
        }}
      />
      {optionGroup.relativeMode && (
        <div className="max-w-sm space-y-2">
          <label
            htmlFor={`reference-option-${question.id}`}
            className="block text-sm font-medium"
          >
            Reference option
          </label>
          <Select
            value={optionGroup.referenceId}
            items={optionItems}
            disabled={disabled}
            onValueChange={(id) => {
              if (id) optionReference(id);
            }}
          >
            <SelectTrigger
              id={`reference-option-${question.id}`}
              className="w-full data-[size=default]:h-10"
            >
              <SelectValue placeholder="Select a positive option weight" />
            </SelectTrigger>
            <SelectContent>
              {optionItems.map((item, index) => (
                <SelectItem
                  key={item.value}
                  value={item.value}
                  disabled={!canReference(optionGroup.entries[index])}
                >
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <ol className="space-y-5">
        {options.map((option, index) => {
          const entry = optionGroup.entries[index];
          const error = errors[`options.${question.id}.${option.id}`];
          return (
            <li key={option.id} className="space-y-3">
              <p className="text-sm break-words">
                {option.position}. {option.label}
              </p>
              <div className="grid max-w-xl gap-4 sm:grid-cols-2">
                {optionGroup.relativeMode && (
                  <div className="space-y-2">
                    <label
                      htmlFor={`relative-option-${option.id}`}
                      className="block text-sm font-medium"
                    >
                      Relative weight
                    </label>
                    <Input
                      id={`relative-option-${option.id}`}
                      aria-label={`Relative option weight: ${option.label}`}
                      className="h-10"
                      inputMode="decimal"
                      autoComplete="off"
                      value={entry.relative}
                      aria-invalid={!!error}
                      aria-describedby={
                        error ? `option-error-${option.id}` : undefined
                      }
                      onChange={(event) => {
                        onOptions(
                          editRelative(
                            optionGroup,
                            option.id,
                            event.target.value,
                          ),
                        );
                      }}
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <label
                    htmlFor={
                      !optionGroup.relativeMode
                        ? `option-percent-${option.id}`
                        : undefined
                    }
                    className="block text-sm font-medium"
                  >
                    % of question weight
                  </label>
                  {optionGroup.relativeMode ? (
                    <output
                      aria-label={`Option percentage: ${option.label}`}
                      className="flex min-h-10 items-center text-sm tabular-nums"
                    >
                      {optionPercentages[index]
                        ? `${optionPercentages[index]}%`
                        : 'Not set'}
                    </output>
                  ) : (
                    <Input
                      id={`option-percent-${option.id}`}
                      aria-label={`Option percentage: ${option.label}`}
                      className="h-10"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0–100"
                      value={entry.percentage}
                      aria-invalid={!!error}
                      aria-describedby={
                        error ? `option-error-${option.id}` : undefined
                      }
                      onChange={(event) =>
                        onOptions(
                          editPercentage(
                            optionGroup,
                            option.id,
                            event.target.value,
                          ),
                        )
                      }
                    />
                  )}
                </div>
              </div>
              <FieldError id={`option-error-${option.id}`} message={error} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
