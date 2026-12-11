import { Link } from 'react-router-dom';
import type { AssessmentDetail } from '@/schemas/assessment.schema';

const scoreFormat = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 4,
});
const timestamp = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'long',
});
export function AssessmentOverview({
  assessment,
}: {
  assessment: AssessmentDetail;
}) {
  const version = assessment.modelVersion.calculatorVersion;
  const ownDecision = version.decisionOptions.find(
    (option) => option.id === assessment.myFeedback?.decisionOptionId,
  )?.label;
  const base = `/calculators-management/${version.calculator.id}`;
  return (
    <div className="space-y-6">
      <section aria-label="Calculated result">
        <dl className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-2">
            <dt className="text-sm text-muted-foreground">Calculated score</dt>
            <dd className="text-[32px] leading-10 font-semibold tabular-nums">
              {scoreFormat.format(Number(assessment.score))}%
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-sm text-muted-foreground">
              Calculated decision
            </dt>
            <dd className="text-2xl leading-10 font-semibold break-words">
              {assessment.decisionOption.label}
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-sm text-muted-foreground">Your feedback</dt>
            <dd className="text-2xl leading-10 font-semibold break-words">
              {assessment.myFeedback
                ? (ownDecision ?? 'Saved clinical decision')
                : 'Not provided'}
            </dd>
          </div>
        </dl>
      </section>
      <section
        aria-labelledby="assessment-information-heading"
        className="space-y-6 border-t pt-6"
      >
        <h2
          id="assessment-information-heading"
          className="text-base font-medium"
        >
          Assessment information
        </h2>
        <dl className="grid gap-x-8 gap-y-6 text-sm sm:grid-cols-2">
          <div className="space-y-2">
            <dt className="text-muted-foreground">Submitted</dt>
            <dd>
              <time dateTime={assessment.createdAt}>
                {timestamp.format(new Date(assessment.createdAt))}
              </time>
            </dd>
          </div>
          <div className="min-w-0 space-y-2">
            <dt className="text-muted-foreground">Submitted by</dt>
            <dd className="break-words" title={assessment.user?.id}>
              {assessment.user
                ? assessment.user.name?.trim() || 'Unnamed user'
                : null}
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-muted-foreground">Calculator</dt>
            <dd>
              <Link
                className="text-primary hover:underline break-words"
                to={base}
              >
                {version.calculator.name}
              </Link>
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-muted-foreground">Questionnaire</dt>
            <dd>
              <Link
                className="text-primary hover:underline"
                to={`${base}/versions/${version.id}`}
              >
                v{version.version}
              </Link>
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-muted-foreground">Model</dt>
            <dd>
              <Link
                className="text-primary hover:underline"
                to={`${base}/versions/${version.id}/models/${assessment.modelVersion.id}`}
              >
                v{assessment.modelVersion.version}
              </Link>
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-muted-foreground">Questions answered</dt>
            <dd className="tabular-nums">
              {assessment.answers.length} of {version.questions.length}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
