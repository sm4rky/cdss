import { CircleCheck } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import type { ResultSummary } from '@/lib/assessment-result';
const scoreFormat = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
});
export function AssessmentResultSummary({ result }: { result: ResultSummary }) {
  const score = Number(result.score);
  return (
    <>
      <header className="space-y-2">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CircleCheck className="size-4 text-primary" aria-hidden />
          Assessment completed
        </p>
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          {result.calculatorName ?? 'Assessment result'}
          {result.questionnaireVersion !== undefined
            ? ` v${result.questionnaireVersion}`
            : ''}
        </h1>
      </header>
      <section
        aria-label="Assessment result"
        className="space-y-6 border-y py-6"
      >
        <div className="space-y-3">
          <h2 className="text-sm text-muted-foreground">Calculated score</h2>
          <p className="text-[32px] leading-10 font-semibold tracking-tight tabular-nums">
            {scoreFormat.format(score)}%
          </p>
          <Progress value={score} aria-label="Normalized calculated score" />
          <p className="text-xs leading-5 text-muted-foreground">
            Normalized score on a 0–100 scale.
          </p>
        </div>
        <div className="space-y-2">
          <h2 className="text-sm text-muted-foreground">Calculated decision</h2>
          <p className="text-2xl leading-8 font-semibold break-words">
            {result.decision.label}
          </p>
        </div>
      </section>
      <dl className="flex flex-wrap gap-x-6 gap-y-3 text-xs sm:text-sm">
        {result.modelVersion !== undefined && (
          <div className="flex items-baseline gap-2">
            <dt className="text-muted-foreground">Model version</dt>
            <dd>v{result.modelVersion}</dd>
          </div>
        )}
        {result.answeredQuestions !== undefined &&
          result.totalQuestions !== undefined && (
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">Questions answered</dt>
              <dd>
                {result.answeredQuestions} of {result.totalQuestions}
              </dd>
            </div>
          )}
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <dt className="text-muted-foreground">Completed</dt>
          <dd>
            <time dateTime={result.createdAt}>
              {new Date(result.createdAt).toLocaleString('en-US', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </time>
          </dd>
        </div>
      </dl>
    </>
  );
}
