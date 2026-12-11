import { AssessmentSummaryFields } from '@/components/assessments/assessment-summary-fields';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck } from 'lucide-react';
import type {
  ModelDetails,
  Questionnaire,
} from '@/schemas/calculator-management.schema';
import { Badge } from '@/components/ui/badge';

const sources = {
  MANUAL: 'Manual',
  TRAINING: 'Training',
  TRAINING_EDITED: 'Training (edited)',
};
const timestamp = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'long',
});

export function ModelOverview({
  calculatorId,
  questionnaire,
  model,
  published,
  actions,
}: {
  calculatorId: string;
  questionnaire: Questionnaire;
  model: ModelDetails;
  published: boolean;
  actions: ReactNode;
}) {
  const parent = questionnaire.modelVersions.find(
    (item) => item.id === model.parentModelId,
  );
  return (
    <section aria-labelledby="model-details-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="model-details-heading" className="text-base font-semibold">
          Model details
        </h2>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      <dl className="grid grid-cols-1 gap-x-8 gap-y-6 text-sm md:grid-cols-2">
        <div className="space-y-2">
          <dt className="text-muted-foreground">Status</dt>
          <dd>
            <Badge variant={model.status === 'READY' ? 'success' : 'secondary'}>
              {model.status === 'READY' ? 'Ready' : 'Draft'}
            </Badge>
          </dd>
        </div>
        {published && (
          <div className="space-y-2">
            <dt className="text-muted-foreground">Publication</dt>
            <dd className="flex items-center gap-2">
              <CircleCheck
                className="size-4 text-green-600 dark:text-green-400"
                strokeWidth={1.5}
                aria-hidden
              />
              Published
            </dd>
          </div>
        )}
        <div className="space-y-2">
          <dt className="text-muted-foreground">Source</dt>
          <dd>{sources[model.source]}</dd>
        </div>
        {model.parentModelId && (
          <div className="space-y-2">
            <dt className="text-muted-foreground">Based on</dt>
            <dd>
              <Link
                className="font-medium text-primary hover:underline"
                to={`/calculators-management/${calculatorId}/versions/${questionnaire.id}/models/${model.parentModelId}`}
              >
                {parent ? `v${parent.version}` : 'View source model'}
              </Link>
            </dd>
          </div>
        )}
        {model.trainingRunId && (
          <div className="space-y-2">
            <dt className="text-muted-foreground">Training run</dt>
            <dd>
              <Link
                className="font-medium text-primary hover:underline"
                to={`/training/${model.trainingRunId}`}
              >
                View training run
              </Link>
            </dd>
          </div>
        )}
        <AssessmentSummaryFields summary={model.assessmentSummary} />
        {(
          [
            ['Created', model.createdAt],
            ['Updated', model.updatedAt],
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
