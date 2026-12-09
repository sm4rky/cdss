import { FieldError } from '@/components/shared/field-error';
import { Trash2 } from 'lucide-react';
import type { Option } from '@/components/calculators/questionnaire-editor-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function DecisionEditor({
  decision,
  index,
  error,
  onChange,
  onRemove,
}: {
  decision: Option;
  index: number;
  error?: string;
  onChange: (label: string) => void;
  onRemove: () => void;
}) {
  return (
    <>
      <div className="flex items-end gap-2">
        <div className="flex-1 space-y-2">
          <label
            htmlFor={`decision-${decision.key}`}
            className="text-sm font-medium"
          >
            Decision {index + 1}
          </label>
          <Input
            id={`decision-${decision.key}`}
            value={decision.label}
            placeholder="Enter the decision label"
            aria-invalid={!!error}
            aria-describedby={
              error ? `decision-error-${decision.key}` : undefined
            }
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove decision ${index + 1}`}
          onClick={onRemove}
        >
          <Trash2 className="size-4" strokeWidth={1.5} aria-hidden />
        </Button>
      </div>
      <FieldError id={`decision-error-${decision.key}`} message={error} />
    </>
  );
}
