import { Target } from 'lucide-react';
import type {
  Questionnaire,
  ScoringMethod,
} from '@/schemas/calculator-management.schema';
import {
  canReference,
  displayedPercentages,
  editPercentage,
  editRelative,
  type WeightGroup,
} from '@/components/calculators/relative-weights';
import { usesOptions } from '@/components/calculators/model-scoring-form';
import { OptionWeightsEditor } from '@/components/calculators/option-weights-editor';
import { FieldError } from '@/components/shared/field-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const labels = {
  YES_NO: 'Yes / No',
  SINGLE_OPTION: 'Single option',
  SUM_SELECTED: 'Sum selected',
  ANY_SELECTED: 'Any selected',
};
export function QuestionScoringEditor({
  question,
  questionGroup,
  optionGroup,
  optionBaseline,
  method,
  errors,
  disabled,
  onQuestions,
  onOptions,
  onError,
  onMethod,
  onReference,
}: {
  question: Questionnaire['questions'][number];
  questionGroup: WeightGroup;
  optionGroup: WeightGroup;
  optionBaseline: WeightGroup;
  method: ScoringMethod;
  errors: Record<string, string>;
  disabled: boolean;
  onQuestions: (value: WeightGroup) => void;
  onOptions: (value: WeightGroup) => void;
  onError: (message: string) => void;
  onMethod: (value: ScoringMethod) => void;
  onReference: () => void;
}) {
  const questionIndex = questionGroup.entries.findIndex(
    (entry) => entry.id === question.id,
  );
  const weight = questionGroup.entries[questionIndex];
  const percentage = displayedPercentages(questionGroup)[questionIndex];
  const options = [...question.options].sort((a, b) => a.position - b.position);
  const methods =
    question.type === 'MULTI_SELECT'
      ? (['SUM_SELECTED', 'ANY_SELECTED'] as const)
      : [method];
  const relative = questionGroup.relativeMode;
  return (
    <li className="flex gap-4 border-b py-6">
      <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">
        {question.position}.
      </span>
      <div className="min-w-0 flex-1 space-y-4">
        <h3 className="text-base font-medium leading-6 break-words">
          {question.prompt}
        </h3>
        {question.type === 'NUMBER' ? (
          <p className="text-sm text-muted-foreground">
            Number scoring is not supported yet. Save this model as a draft.
          </p>
        ) : (
          <div
            className={`grid gap-4 sm:grid-cols-2 ${relative ? 'max-w-3xl lg:grid-cols-3' : 'max-w-xl'}`}
          >
            {relative && (
              <div className="space-y-2">
                <label
                  htmlFor={`relative-question-${question.id}`}
                  className="block text-sm font-medium"
                >
                  Relative weight
                </label>
                <div className="flex gap-2">
                  <Input
                    id={`relative-question-${question.id}`}
                    aria-label={`Question ${question.position} relative weight`}
                    className="h-10 min-w-0"
                    inputMode="decimal"
                    autoComplete="off"
                    value={weight.relative}
                    aria-invalid={!!errors[`questions.${question.id}`]}
                    aria-describedby={
                      errors[`questions.${question.id}`]
                        ? `question-error-${question.id}`
                        : undefined
                    }
                    onChange={(event) =>
                      onQuestions(
                        editRelative(
                          questionGroup,
                          question.id,
                          event.target.value,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant={
                      questionGroup.referenceId === question.id
                        ? 'secondary'
                        : 'outline'
                    }
                    className="size-10"
                    size="icon"
                    aria-label={`Use question ${question.position} as reference`}
                    aria-pressed={questionGroup.referenceId === question.id}
                    title={
                      canReference(weight)
                        ? 'Set this weight to 1 and rescale the others'
                        : 'A positive weight is required'
                    }
                    disabled={disabled || !canReference(weight)}
                    onClick={onReference}
                  >
                    <Target className="size-4" strokeWidth={1.5} aria-hidden />
                  </Button>
                </div>
              </div>
            )}
            <div className="space-y-2">
              <label
                htmlFor={!relative ? `weight-${question.id}` : undefined}
                className="block text-sm font-medium"
              >
                Weight (%)
              </label>
              {relative ? (
                <output
                  aria-label={`Question ${question.position} percentage`}
                  className="flex min-h-10 items-center text-sm tabular-nums"
                >
                  {percentage ? `${percentage}%` : 'Not set'}
                </output>
              ) : (
                <Input
                  id={`weight-${question.id}`}
                  aria-label={`Question ${question.position} weight (%)`}
                  className="h-10"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0–100"
                  value={weight.percentage}
                  aria-invalid={!!errors[`questions.${question.id}`]}
                  aria-describedby={
                    errors[`questions.${question.id}`]
                      ? `question-error-${question.id}`
                      : undefined
                  }
                  onChange={(event) =>
                    onQuestions(
                      editPercentage(
                        questionGroup,
                        question.id,
                        event.target.value,
                      ),
                    )
                  }
                />
              )}
            </div>
            <div className="space-y-2">
              <p
                id={`method-label-${question.id}`}
                className="text-sm font-medium"
              >
                Scoring method
              </p>
              {methods.length > 1 ? (
                <Select
                  value={method}
                  items={methods.map((value) => ({
                    value,
                    label: labels[value],
                  }))}
                  disabled={disabled}
                  onValueChange={(value) => {
                    if (value) onMethod(value as ScoringMethod);
                  }}
                >
                  <SelectTrigger
                    id={`method-${question.id}`}
                    aria-labelledby={`method-label-${question.id}`}
                    className="w-full data-[size=default]:h-10"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {methods.map((value) => (
                      <SelectItem key={value} value={value}>
                        {labels[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="flex min-h-10 items-center text-sm">
                  {labels[method]}
                </p>
              )}
            </div>
          </div>
        )}
        <FieldError
          id={`question-error-${question.id}`}
          message={
            errors[`questions.${question.id}`] ??
            errors[`method.${question.id}`]
          }
        />
        {usesOptions(method) && !!options.length && (
          <OptionWeightsEditor
            onError={onError}
            question={question}
            optionGroup={optionGroup}
            optionBaseline={optionBaseline}
            errors={errors}
            disabled={disabled}
            onOptions={onOptions}
          />
        )}
        {!usesOptions(method) && !!options.length && (
          <ol className="space-y-2 text-sm text-muted-foreground">
            {options.map((option) => (
              <li key={option.id}>
                {option.position}. {option.label}
              </li>
            ))}
          </ol>
        )}
      </div>
    </li>
  );
}
