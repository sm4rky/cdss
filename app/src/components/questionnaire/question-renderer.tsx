import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import type {
  AssessmentAnswer,
  AssessmentForm,
} from '@/schemas/assessment.schema';
type Question = AssessmentForm['questions'][number];
type Value = AssessmentAnswer['value'] | undefined;
const rowClass =
  'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm leading-6 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/5';
export function SingleChoiceQuestion({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { id: string; label: string }[];
  value?: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <RadioGroup
      aria-labelledby="question-heading"
      value={value ?? null}
      onValueChange={(value) => {
        if (typeof value === 'string') onChange(value);
      }}
      disabled={disabled}
      className="gap-3"
    >
      {options.map((option) => (
        <label
          key={option.id}
          className={cn(rowClass, disabled && 'cursor-default')}
        >
          <RadioGroupItem value={option.id} />
          <span className="min-w-0 break-words">{option.label}</span>
        </label>
      ))}
    </RadioGroup>
  );
}
export function MultipleChoiceQuestion({
  question,
  value,
  onChange,
  disabled,
}: {
  question: Question;
  value: Value;
  onChange: (value: string[]) => void;
  disabled: boolean;
}) {
  const selected = Array.isArray(value) ? value : [];
  return (
    <div role="group" aria-labelledby="question-heading" className="grid gap-3">
      {[...question.options]
        .sort((a, b) => a.position - b.position)
        .map((option) => (
          <label
            key={option.id}
            className={cn(rowClass, disabled && 'cursor-default')}
          >
            <Checkbox
              checked={selected.includes(option.id)}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...selected, option.id]
                    : selected.filter((id) => id !== option.id),
                )
              }
            />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        ))}
    </div>
  );
}
export function QuestionRenderer({
  question,
  value,
  onChange,
  disabled,
}: {
  question: Question;
  value: Value;
  onChange: (value: Value) => void;
  disabled: boolean;
}) {
  if (question.type === 'YES_NO')
    return (
      <SingleChoiceQuestion
        options={[
          { id: 'yes', label: 'Yes' },
          { id: 'no', label: 'No' },
        ]}
        value={typeof value === 'boolean' ? (value ? 'yes' : 'no') : undefined}
        onChange={(value) => onChange(value === 'yes')}
        disabled={disabled}
      />
    );
  if (question.type === 'SINGLE_SELECT')
    return (
      <SingleChoiceQuestion
        options={[...question.options].sort((a, b) => a.position - b.position)}
        value={typeof value === 'string' ? value : undefined}
        onChange={onChange}
        disabled={disabled}
      />
    );
  if (question.type === 'MULTI_SELECT')
    return (
      <MultipleChoiceQuestion
        question={question}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
    );
  return (
    <p
      role="alert"
      className="rounded-lg border p-4 text-sm text-muted-foreground"
    >
      This questionnaire contains a numeric question. Numeric scoring is not
      supported by the calculator service, so this assessment cannot be
      submitted.
    </p>
  );
}
