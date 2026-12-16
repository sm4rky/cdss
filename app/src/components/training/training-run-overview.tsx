import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { trainingStatuses } from '@/components/training/training-status';
import type { Questionnaire } from '@/schemas/calculator-management.schema';
import type { TrainingRunDetail } from '@/schemas/training.schema';
import {
  decisionLabels,
  splitLabels,
  trainingDuration,
  trainingNumber,
  trainingSplits,
  trainingTimestamp,
} from '@/components/training/training-details-data';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export function TrainingRunOverview({
  run,
  questionnaire,
}: {
  run: TrainingRunDetail;
  questionnaire?: Questionnaire;
}) {
  const report = run.status === 'SUCCEEDED' ? run.report : null;
  const labels = decisionLabels(
    questionnaire,
    run.config.ordinal.decisionOptionIds,
  );
  const duration = trainingDuration(run);
  const version = run.baseModelVersion.calculatorVersion;
  const versionPath =
    '/calculators-management/' +
    version.calculatorId +
    '/versions/' +
    version.id;
  const total = report
    ? trainingSplits.reduce((sum, s) => sum + report.sampleCounts[s].total, 0)
    : null;
  const splitColors = ['bg-primary', 'bg-primary/50', 'bg-primary/20'];
  return (
    <div className="space-y-8">
      {run.status === 'QUEUED' && (
        <p role="status" className="text-sm text-muted-foreground">
          Waiting for training to start. Results will appear when training
          finishes.
        </p>
      )}
      {run.status === 'RUNNING' && (
        <p role="status" className="text-sm text-muted-foreground">
          Training is in progress. Results will appear when training finishes.
        </p>
      )}
      {run.status === 'FAILED' && (
        <p role="alert" className="text-sm text-destructive">
          Training could not be completed. The original configuration is
          preserved.
        </p>
      )}
      {run.status === 'CANCELLED' && (
        <p className="text-sm text-muted-foreground">
          Training was cancelled. A worker calculation may continue, but its
          result will not be accepted.
        </p>
      )}
      {run.status === 'SUCCEEDED' && !report && (
        <p className="text-sm text-muted-foreground">
          Training completed, but its report is unavailable.
        </p>
      )}
      <section
        aria-labelledby="training-run-details-heading"
        className="space-y-6"
      >
        <h2 id="training-run-details-heading" className="text-base font-semibold">
          Run details
        </h2>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-6 text-sm md:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <dt className="text-muted-foreground">Calculator</dt>
            <dd className="break-words">
              <Link
                className="font-medium text-primary hover:underline"
                to={`/calculators-management/${version.calculatorId}`}
              >
                {version.calculator.name}
              </Link>
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              <Badge variant={trainingStatuses[run.status].variant}>
                {trainingStatuses[run.status].label}
              </Badge>
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-muted-foreground">Questionnaire</dt>
            <dd>
              <Link
                className="font-medium text-primary hover:underline"
                to={versionPath}
              >
                v{version.version}
              </Link>
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-muted-foreground">Base model</dt>
            <dd>
              <Link
                className="font-medium text-primary hover:underline"
                to={`${versionPath}/models/${run.baseModelVersionId}`}
              >
                v{run.baseModelVersion.version}
              </Link>
            </dd>
          </div>
          {total !== null && (
            <div className="space-y-2">
              <dt className="text-muted-foreground">Eligible assessments</dt>
              <dd className="tabular-nums">{total.toLocaleString('en-US')}</dd>
            </div>
          )}
          <div className="space-y-2">
            <dt className="text-muted-foreground">
              Required clinician agreement
            </dt>
            <dd className="tabular-nums">
              {trainingNumber.format(run.config.consensusThreshold * 100)}%
            </dd>
          </div>
          {(
            [
              ['Created', run.createdAt],
              ['Started', run.startedAt],
              ['Finished', run.finishedAt],
            ] as const
          ).map(([label, date]) => (
            <div key={label} className="space-y-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                {date ? (
                  <time dateTime={date}>
                    {trainingTimestamp.format(new Date(date))}
                  </time>
                ) : (
                  'Not yet'
                )}
              </dd>
            </div>
          ))}
          {duration !== null && (
            <div className="space-y-2">
              <dt className="text-muted-foreground">Training duration</dt>
              <dd className="tabular-nums">{duration}</dd>
            </div>
          )}
        </dl>
      </section>
      <section
        aria-labelledby="training-distribution-heading"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="training-distribution-heading"
            className="text-base font-semibold"
          >
            Dataset distribution
          </h2>
          {total !== null && (
            <p className="text-sm tabular-nums">
              {total.toLocaleString('en-US')} eligible assessments
            </p>
          )}
        </div>
        <div aria-hidden className="flex h-2 overflow-hidden rounded-sm">
          {trainingSplits.map((s, i) => (
            <div
              key={s}
              className={splitColors[i]}
              style={{ width: `${run.config.splitPercentages[s]}%` }}
            />
          ))}
        </div>
        <Table aria-label="Dataset allocation">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>Dataset</TableHead>
              <TableHead className="text-right">Configured</TableHead>
              {report && (
                <TableHead className="text-right">Assessments</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {trainingSplits.map((s) => (
              <TableRow key={s}>
                <TableCell>{splitLabels[s]}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {run.config.splitPercentages[s]}%
                </TableCell>
                {report && (
                  <TableCell className="text-right tabular-nums">
                    {report.sampleCounts[s].total.toLocaleString('en-US')}
                  </TableCell>
                )}
              </TableRow>
            ))}
            {total !== null && (
              <TableRow className="font-medium">
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">100%</TableCell>
                <TableCell className="text-right tabular-nums">
                  {total.toLocaleString('en-US')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {!report && (
          <p className="text-xs text-muted-foreground">
            Actual assessment counts are available with the completed report.
          </p>
        )}
        {report && questionnaire && (
          <>
            <Table aria-label="Decision distribution">
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead>Decision</TableHead>
                  {trainingSplits.map((s) => (
                    <TableHead key={s} className="text-right">
                      {splitLabels[s]}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {labels.map((d) => {
                  const counts = trainingSplits.map(
                    (s) => report.sampleCounts[s].byDecision[d.id],
                  );
                  const complete = counts.every((n) => n !== undefined);
                  return (
                    <TableRow key={d.id}>
                      <TableCell className="min-w-36 whitespace-normal break-words">
                        {d.label}
                      </TableCell>
                      {counts.map((n, i) => (
                        <TableCell
                          key={trainingSplits[i]}
                          className="text-right tabular-nums"
                        >
                          {n === undefined
                            ? 'Unavailable'
                            : n.toLocaleString('en-US')}
                        </TableCell>
                      ))}
                      <TableCell className="text-right tabular-nums">
                        {complete
                          ? counts
                              .reduce((sum, n) => sum + n, 0)
                              .toLocaleString('en-US')
                          : 'Unavailable'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </>
        )}
      </section>
    </div>
  );
}
