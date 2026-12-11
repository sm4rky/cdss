import type { AssessmentSummary } from '@/schemas/calculator-management.schema';

const count = new Intl.NumberFormat('en-US');

export function AssessmentSummaryFields({
  summary,
}: {
  summary: AssessmentSummary | undefined;
}) {
  if (!summary) return null;
  return (
    <>
      <div className="min-w-0 space-y-2">
        <dt className="text-muted-foreground">Total assessments</dt>
        <dd className="break-words tabular-nums">
          {count.format(summary.totalSubmitted)}
        </dd>
      </div>
      <div className="min-w-0 space-y-2">
        <dt className="text-muted-foreground">With feedback</dt>
        <dd className="break-words tabular-nums">
          {count.format(summary.totalWithFeedback)}
        </dd>
      </div>
    </>
  );
}
