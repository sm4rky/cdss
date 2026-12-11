import type { CalculatorDetails } from '@/schemas/calculator-management.schema';
import { AssessmentSummaryFields } from '@/components/assessments/assessment-summary-fields';
import { CalculatorRenameDialog } from '@/components/calculators/calculator-rename-dialog';
import { Badge } from '@/components/ui/badge';

const timestamp = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'long',
});

export function CalculatorOverview({
  calculator,
}: {
  calculator: CalculatorDetails;
}) {
  return (
    <section aria-labelledby="calculator-details-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="calculator-details-heading" className="text-base font-semibold">
          Calculator details
        </h2>
        <CalculatorRenameDialog calculator={calculator} />
      </div>
      <dl className="grid grid-cols-1 gap-x-8 gap-y-6 text-sm md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <dt className="text-muted-foreground">Name</dt>
          <dd className="break-words">{calculator.name}</dd>
        </div>
        {calculator.publication && (
          <div className="space-y-2">
            <dt className="text-muted-foreground">Publication</dt>
            <dd>
              <Badge variant="success">Published</Badge>
            </dd>
          </div>
        )}
        <AssessmentSummaryFields summary={calculator.assessmentSummary} />
        {(
          [
            ['Created', calculator.createdAt],
            ['Updated', calculator.updatedAt],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="space-y-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>
              <time dateTime={value}>{timestamp.format(new Date(value))}</time>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
