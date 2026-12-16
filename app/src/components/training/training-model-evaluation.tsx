import { ConfusionMatrix } from '@/components/training/confusion-matrix';
import { useState } from 'react';
import type { Questionnaire } from '@/schemas/calculator-management.schema';
import type { TrainingReport, TrainingSplit } from '@/schemas/training.schema';
import {
  decisionLabels,
  matrixSummary,
  splitLabels,
  trainingNumber,
  trainingSplits,
} from '@/components/training/training-details-data';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
export function TrainingModelEvaluation({
  report,
  questionnaire,
}: {
  report: TrainingReport;
  questionnaire: Questionnaire;
}) {
  const [split, setSplit] = useState<TrainingSplit>('TEST');
  const labels = decisionLabels(
    questionnaire,
    report.confusionMatrixAxes.order,
  );
  const total = report.sampleCounts[split].total;
  const metrics = report.selected[split];
  const summary = matrixSummary(metrics.confusionMatrix, labels.length, total);
  const ready = total > 0 && summary !== null;
  const agreement =
    ready &&
    Number.isFinite(metrics.accuracy) &&
    metrics.accuracy >= 0 &&
    metrics.accuracy <= 1
      ? trainingNumber.format(metrics.accuracy * 100) + '%'
      : 'Unavailable';
  const error =
    ready &&
    Number.isFinite(metrics.meanAbsoluteOrdinalError) &&
    metrics.meanAbsoluteOrdinalError >= 0
      ? trainingNumber.format(metrics.meanAbsoluteOrdinalError)
      : 'Unavailable';
  return (
    <section
      aria-labelledby="training-evaluation-heading"
      className="min-w-0 space-y-6 border-t pt-8"
    >
      <h2 id="training-evaluation-heading" className="text-base font-semibold">
        Model evaluation
      </h2>
      <Tabs
        value={split}
        onValueChange={(value) => {
          const next = trainingSplits.find((s) => s === value);
          if (next) setSplit(next);
        }}
        className="min-w-0 gap-6"
      >
        <div className="min-w-0 overflow-x-auto border-b">
          <TabsList
            aria-label="Evaluation dataset"
            variant="line"
            className="gap-2 p-0 group-data-horizontal/tabs:h-12"
          >
            {trainingSplits.map((s) => (
              <TabsTrigger
                key={s}
                value={s}
                className="h-12 flex-none rounded-none px-3"
              >
                {splitLabels[s]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value={split} className="min-w-0">
          <div aria-label="Training result" className="min-w-0 space-y-6">
            <dl className="grid grid-cols-3 gap-3 sm:gap-6">
              <div className="min-w-0 space-y-2">
                <dt className="text-xs leading-5 text-muted-foreground sm:text-sm">
                  Assessments
                </dt>
                <dd className="text-xl font-semibold tabular-nums sm:text-2xl">
                  {total.toLocaleString('en-US')}
                </dd>
              </div>
              <div className="min-w-0 space-y-2">
                <dt className="text-xs leading-5 text-muted-foreground sm:text-sm">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          className="text-left underline decoration-dotted underline-offset-4"
                        />
                      }
                    >
                      Decision error
                    </TooltipTrigger>
                    <TooltipContent className="max-w-72">
                      The average number of decision categories separating model
                      decisions from clinician feedback. Lower values indicate
                      closer agreement.
                    </TooltipContent>
                  </Tooltip>
                </dt>
                <dd className="text-xl font-semibold tabular-nums sm:text-2xl">
                  {error}
                </dd>
              </div>
              <div className="min-w-0 space-y-2">
                <dt className="text-xs leading-5 text-muted-foreground sm:text-sm">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          className="text-left underline decoration-dotted underline-offset-4"
                        />
                      }
                    >
                      Agreement
                    </TooltipTrigger>
                    <TooltipContent className="max-w-72">
                      Agreement with clinician feedback
                    </TooltipContent>
                  </Tooltip>
                </dt>
                <dd className="text-xl font-semibold tabular-nums sm:text-2xl">
                  {agreement}
                </dd>
              </div>
            </dl>
            <ConfusionMatrix
              labels={labels}
              matrix={metrics.confusionMatrix}
              total={total}
            />
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
