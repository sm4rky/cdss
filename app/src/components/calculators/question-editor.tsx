import { FieldError } from '@/components/shared/field-error';
import { Plus, Trash2 } from 'lucide-react';
import type { QuestionType } from '@/schemas/calculator-management.schema';
import {
  hasOptions,
  newOption,
  type Question,
} from '@/components/calculators/questionnaire-editor-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const typeItems = [
  { value: 'YES_NO', label: 'Yes / No' },
  { value: 'SINGLE_SELECT', label: 'Single select' },
  { value: 'MULTI_SELECT', label: 'Multiple select' },
  { value: 'NUMBER', label: 'Number' },
] satisfies { value: QuestionType; label: string }[];

export function QuestionEditor({
  question,
  index,
  errors,
  disabled,
  onChange,
  onRemove,
}: {
  question: Question;
  index: number;
  errors: Record<string, string>;
  disabled: boolean;
  onChange: (patch: Partial<Question>) => void;
  onRemove: () => void;
}) {
  const path = `questions.${index}`;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-sm font-medium">Question {index + 1}</h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove question ${index + 1}`}
          onClick={onRemove}
        >
          <Trash2 className="size-4" strokeWidth={1.5} aria-hidden />
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-4">
        <div className="space-y-2">
          <label
            htmlFor={`prompt-${question.key}`}
            className="text-sm font-medium"
          >
            Prompt
          </label>
          <Textarea
            id={`prompt-${question.key}`}
            value={question.prompt}
            placeholder="Enter the question"
            aria-invalid={!!errors[`${path}.prompt`]}
            aria-describedby={
              errors[`${path}.prompt`]
                ? `prompt-error-${question.key}`
                : undefined
            }
            onChange={(event) =>
              onChange({
                prompt: event.target.value,
              })
            }
          />
          <FieldError
            id={`prompt-error-${question.key}`}
            message={errors[`${path}.prompt`]}
          />
        </div>
        <div className="space-y-2">
          <label
            htmlFor={`type-${question.key}`}
            className="text-sm font-medium"
          >
            Question type
          </label>
          <Select
            items={typeItems}
            value={question.type}
            disabled={disabled}
            onValueChange={(value) => {
              if (value)
                onChange({
                  type: value as QuestionType,
                  options: hasOptions(value as QuestionType)
                    ? question.options.length
                      ? question.options
                      : [newOption(), newOption()]
                    : [],
                });
            }}
          >
            <SelectTrigger id={`type-${question.key}`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {typeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {hasOptions(question.type) && (
        <div className="space-y-3 border-l-2 pl-4 sm:pl-6">
          <p className="text-sm font-medium">Options</p>
          <FieldError
            id={`options-error-${question.key}`}
            message={errors[`${path}.options`]}
          />
          {question.options.map((option, optionIndex) => (
            <div key={option.key} className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-xs text-muted-foreground tabular-nums">
                  {optionIndex + 1}.
                </span>
                <Input
                  aria-label={`Question ${index + 1} option ${optionIndex + 1}`}
                  value={option.label}
                  placeholder="Option label"
                  aria-invalid={
                    !!errors[`${path}.options.${optionIndex}.label`]
                  }
                  aria-describedby={
                    errors[`${path}.options.${optionIndex}.label`]
                      ? `option-error-${option.key}`
                      : undefined
                  }
                  onChange={(event) =>
                    onChange({
                      options: question.options.map((item) =>
                        item.key === option.key
                          ? {
                              ...item,
                              label: event.target.value,
                            }
                          : item,
                      ),
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove question ${index + 1} option ${optionIndex + 1}`}
                  onClick={() =>
                    onChange({
                      options: question.options.filter(
                        (item) => item.key !== option.key,
                      ),
                    })
                  }
                >
                  <Trash2 className="size-4" strokeWidth={1.5} aria-hidden />
                </Button>
              </div>
              <FieldError
                id={`option-error-${option.key}`}
                message={errors[`${path}.options.${optionIndex}.label`]}
              />
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange({
                options: [...question.options, newOption()],
              })
            }
          >
            <Plus className="size-4" strokeWidth={1.5} aria-hidden />
            Add option
          </Button>
        </div>
      )}
    </div>
  );
}
