import type { AssessmentDetail } from '@/schemas/assessment.schema';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
const countFormat = new Intl.NumberFormat('en-US');
export function AssessmentFeedbackSummary({
  assessment,
}: {
  assessment: AssessmentDetail;
}) {
  const counts = new Map(
    assessment.feedbackSummary.map((row) => [row.decisionOptionId, row.count]),
  );
  const feedbackTotal = assessment.feedbackSummary.reduce(
    (total, row) => total + row.count,
    0,
  );
  const decisions = [
    ...assessment.modelVersion.calculatorVersion.decisionOptions,
  ].sort((a, b) => a.position - b.position);
  return (
    <section
      aria-labelledby="feedback-summary-heading"
      className="min-w-0 space-y-4 border-t pt-6"
    >
      <h2 id="feedback-summary-heading" className="text-base font-medium">
        Feedback summary{' '}
        <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">
          {countFormat.format(feedbackTotal)}
        </span>
      </h2>
      <Table aria-label="Feedback by decision" className="table-fixed">
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Decision</TableHead>
            <TableHead className="w-24 text-right">Feedback</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {decisions.length ? (
            decisions.map((decision) => (
              <TableRow key={decision.id}>
                <TableCell className="py-4 whitespace-normal break-words">
                  {decision.label}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {countFormat.format(counts.get(decision.id) ?? 0)}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell
                colSpan={2}
                className="h-32 text-center text-muted-foreground whitespace-normal"
              >
                No decisions in this questionnaire
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
