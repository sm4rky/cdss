import type { AssessmentDetail } from '@/schemas/assessment.schema';

const questionTypes = {
  YES_NO: 'Yes / No',
  SINGLE_SELECT: 'Single select',
  MULTI_SELECT: 'Multiple select',
  NUMBER: 'Number',
};
export function AssessmentAnswers({
  assessment,
}: {
  assessment: AssessmentDetail;
}) {
  const questions = [
    ...assessment.modelVersion.calculatorVersion.questions,
  ].sort((a, b) => a.position - b.position);
  const answers = new Map(
    assessment.answers.map((answer) => [answer.questionId, answer.value]),
  );
  return (
    <section aria-label="Submitted answers" className="min-w-0 space-y-4">
      <h2 className="text-base font-semibold">
        Answers{' '}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {questions.length}
        </span>
      </h2>
      {questions.length ? (
        <ol className="divide-y">
          {questions.map((question) => {
            const value = answers.get(question.id);
            let labels: string[] = [];
            let fallback: string | undefined;
            if (!answers.has(question.id)) fallback = 'Not answered';
            else if (question.type === 'YES_NO' && typeof value === 'boolean')
              labels = [value ? 'Yes' : 'No'];
            else if (
              question.type === 'SINGLE_SELECT' &&
              typeof value === 'string'
            ) {
              const option = question.options.find(
                (option) => option.id === value,
              );
              if (option) labels = [option.label];
              else fallback = 'Answer unavailable';
            } else if (
              question.type === 'MULTI_SELECT' &&
              Array.isArray(value)
            ) {
              if (!value.length) fallback = 'None selected';
              else if (
                value.some(
                  (id) => !question.options.some((option) => option.id === id),
                )
              )
                fallback = 'Answer unavailable';
              else
                labels = [...question.options]
                  .sort((a, b) => a.position - b.position)
                  .filter((option) => value.includes(option.id))
                  .map((option) => option.label);
            } else fallback = 'Answer unavailable';
            return (
              <li key={question.id} className="flex gap-4 py-6 first:pt-0">
                <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">
                  {question.position}.
                </span>
                <div className="min-w-0 flex-1 space-y-4">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row">
                    <div className="min-w-0 space-y-2">
                      <h3 className="text-sm font-medium leading-6 break-words">
                        {question.prompt}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {questionTypes[question.type]}
                      </p>
                    </div>
                    <dl className="shrink-0 space-y-1 text-sm lg:w-72">
                      <dt className="text-xs text-muted-foreground">Answer</dt>
                      <dd className="leading-6 break-words">
                        {fallback ? (
                          <span className="text-muted-foreground">
                            {fallback}
                          </span>
                        ) : labels.length > 1 ? (
                          <ul className="space-y-2">
                            {labels.map((label, index) => (
                              <li key={index}>{label}</li>
                            ))}
                          </ul>
                        ) : (
                          labels[0]
                        )}
                      </dd>
                    </dl>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          No questions in this questionnaire
        </p>
      )}
    </section>
  );
}
