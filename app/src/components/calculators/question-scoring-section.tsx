import type {
  Questionnaire,
  ScoringMethod,
} from '@/schemas/calculator-management.schema';
import type { ScoringValues } from '@/components/calculators/model-scoring-form';
import {
  percentageTotal,
  referenceWeight,
} from '@/components/calculators/relative-weights';
import { QuestionScoringEditor } from '@/components/calculators/question-scoring-editor';
import { WeightGroupControls } from '@/components/calculators/weight-group-controls';

export function QuestionScoringSection({
  questionnaire,
  values,
  baseline,
  errors,
  busy,
  onChange,
  onError,
}: {
  questionnaire: Questionnaire;
  values: ScoringValues;
  baseline: ScoringValues;
  errors: Record<string, string>;
  busy: boolean;
  onChange: (values: ScoringValues) => void;
  onError: (message: string) => void;
}) {
  const totalWeight = percentageTotal(values.questions);
  const questions = [...questionnaire.questions].sort(
    (a, b) => a.position - b.position,
  );
  function update(next: ScoringValues) {
    onChange(next);
  }
  function chooseReference(id: string) {
    const result = referenceWeight(values.questions, id);
    if (result.error) onError(`Question weights: ${result.error}`);
    else update({ ...values, questions: result.group });
  }
  return (
    <section aria-labelledby="edit-model-questions-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2
          id="edit-model-questions-heading"
          className="text-base font-semibold"
        >
          Question scoring{' '}
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {questions.length}
          </span>
        </h2>
        <p className="text-sm tabular-nums" aria-live="polite">
          Total weight{' '}
          <span className="ml-2 font-medium">
            <span
              className={
                Number(totalWeight) !== 100 ? 'text-destructive' : undefined
              }
            >
              {totalWeight}
            </span>{' '}
            / 100%
          </span>
        </p>
      </div>
      <div className="border-b">
        <WeightGroupControls
          onError={(message) => onError(`Question weights: ${message}`)}
          id="relative-questions"
          label="Relative question weights"
          group={values.questions}
          baseline={baseline.questions}
          disabled={busy}
          onChange={(group) => update({ ...values, questions: group })}
        />
      </div>
      <ol>
        {questions.map((question) => (
          <QuestionScoringEditor
            onError={onError}
            key={question.id}
            question={question}
            questionGroup={values.questions}
            optionGroup={values.options[question.id]}
            optionBaseline={baseline.options[question.id]}
            method={values.methods[question.id]}
            errors={errors}
            disabled={busy}
            onQuestions={(group) => update({ ...values, questions: group })}
            onOptions={(group) =>
              update({
                ...values,
                options: { ...values.options, [question.id]: group },
              })
            }
            onMethod={(method: ScoringMethod) =>
              update({
                ...values,
                methods: { ...values.methods, [question.id]: method },
              })
            }
            onReference={() => chooseReference(question.id)}
          />
        ))}
      </ol>
    </section>
  );
}
