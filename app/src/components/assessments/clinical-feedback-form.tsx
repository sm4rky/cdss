import { useRef, useState } from 'react';
import { usePutMyFeedback } from '@/hooks/use-assessments';
import type { AssessmentDetail } from '@/schemas/assessment.schema';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Button } from '@/components/ui/button';

export function ClinicalFeedbackForm({
  assessment,
}: {
  assessment: AssessmentDetail;
}) {
  const saved = assessment.myFeedback;
  const options = [
    ...assessment.modelVersion.calculatorVersion.decisionOptions,
  ].sort((a, b) => a.position - b.position);
  const [selected, setSelected] = useState<string | null>(
    saved?.decisionOptionId ?? null,
  );
  const feedback = usePutMyFeedback(assessment.id);
  const lock = useRef(false);
  async function save() {
    if (
      lock.current ||
      !selected ||
      selected === saved?.decisionOptionId ||
      !options.some((o) => o.id === selected)
    )
      return;
    lock.current = true;
    try {
      await feedback.mutateAsync({ decisionOptionId: selected });
    } catch {
      /* Keep selection and display a safe mutation error. */
    } finally {
      lock.current = false;
    }
  }
  return (
    <form
      className="space-y-4"
      aria-busy={feedback.isPending}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <RadioGroup
        aria-label="Clinical decision"
        value={selected}
        onValueChange={(value) => {
          if (typeof value === 'string') setSelected(value);
        }}
        disabled={feedback.isPending}
        className="gap-3"
      >
        {options.map((option) => (
          <label
            key={option.id}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm leading-6 has-focus-visible:ring-2 has-focus-visible:ring-ring has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/5"
          >
            <RadioGroupItem value={option.id} />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        ))}
      </RadioGroup>
      {feedback.isError && (
        <p role="alert" className="text-sm text-destructive">
          Your feedback could not be saved. Your selection has been kept. Please
          try again.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button
          type="submit"
          disabled={
            !selected ||
            feedback.isPending ||
            !options.some((o) => o.id === selected) ||
            selected === saved?.decisionOptionId
          }
        >
          {feedback.isPending
            ? 'Saving...'
            : saved
              ? 'Save changes'
              : 'Submit feedback'}
        </Button>
      </div>
    </form>
  );
}
