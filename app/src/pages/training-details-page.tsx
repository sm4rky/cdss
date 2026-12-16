import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import { getApiStatus } from '@/api/api-client';
import { useTrainingRun } from '@/hooks/use-training';
import { useTrainingEvents } from '@/hooks/use-training-events';
import { useModel, useQuestionnaire } from '@/hooks/use-calculator-management';
import { PageBreadcrumbs } from '@/components/shared/page-breadcrumbs';
import { TrainingRunOverview } from '@/components/training/training-run-overview';
import { TrainingRunActions } from '@/components/training/training-run-actions';
import { TrainingFormulaComparison } from '@/components/training/training-formula-comparison';
import { TrainingModelEvaluation } from '@/components/training/training-model-evaluation';
import { trainingStatuses } from '@/components/training/training-status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function TrainingDetailsPage() {
  const { id = '' } = useParams();
  const valid = z.uuid().safeParse(id).success;
  const query = useTrainingRun(valid ? id : '');
  useTrainingEvents(valid && !query.isError);
  const status = getApiStatus(query.error);
  const missing = !valid || status === 404;
  const forbidden = status === 401 || status === 403;
  const run = valid && !query.isError ? query.data : undefined;
  const version = run?.baseModelVersion.calculatorVersion;
  const questionnaireQuery = useQuestionnaire(
    version?.calculatorId ?? '',
    version?.id ?? '',
  );
  const baseQuery = useModel(
    version?.calculatorId ?? '',
    version?.id ?? '',
    run?.baseModelVersionId ?? '',
  );
  const questionnaire = !questionnaireQuery.isError
    ? questionnaireQuery.data
    : undefined;
  const base = !baseQuery.isError ? baseQuery.data : undefined;
  const versionPath = version
    ? `/calculators-management/${version.calculatorId}/versions/${version.id}`
    : '';
  const report = run?.status === 'SUCCEEDED' ? run.report : null;
  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <div className="space-y-4">
        <PageBreadcrumbs
          root={{ label: 'Training', to: '/training' }}
          items={[
            { label: run ? `Run: ${run.id.slice(0, 8)}` : 'Training details' },
          ]}
        />
        <header className="flex flex-col items-start justify-between gap-4 sm:flex-row">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">
                {missing
                  ? 'Training not found'
                  : forbidden
                    ? 'Training unavailable'
                    : (version?.calculator.name ?? 'Training details')}
              </h1>
              {run && (
                <Badge variant={trainingStatuses[run.status].variant}>
                  {trainingStatuses[run.status].label}
                </Badge>
              )}
            </div>
            {version && run && (
              <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
                <Link className="hover:underline" to={versionPath}>
                  Questionnaire v{version.version}
                </Link>
                <Link
                  className="hover:underline"
                  to={`${versionPath}/models/${run.baseModelVersionId}`}
                >
                  Base model v{run.baseModelVersion.version}
                </Link>
                <span title={run.id} className="text-xs leading-5">
                  Run: {run.id.slice(0, 8)}
                </span>
              </p>
            )}
          </div>
          {run && (
            <div className="flex shrink-0 flex-wrap gap-2">
              <TrainingRunActions key={run.id} run={run} />
            </div>
          )}
        </header>
      </div>
      {missing || query.isError ? (
        <div role="alert" className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {missing
              ? 'This training run could not be found.'
              : forbidden
                ? 'You do not have access to this training run.'
                : 'The training run could not be loaded. Please try again.'}
          </p>
          {!missing && !forbidden && (
            <Button
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Try again
            </Button>
          )}
        </div>
      ) : !run ? (
        <div
          role="status"
          aria-label="Loading training run"
          className="space-y-6"
        >
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <Tabs key={run.id} defaultValue="overview" className="min-w-0 gap-6">
          <div className="min-w-0 overflow-x-auto border-b">
            <TabsList
              variant="line"
              className="gap-2 p-0 group-data-horizontal/tabs:h-12"
            >
              {['Overview', 'Report'].map((tab) => (
                <TabsTrigger
                  key={tab}
                  value={tab.toLowerCase()}
                  className="h-12 flex-none rounded-none px-3"
                >
                  {tab}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <TabsContent value="overview" className="min-w-0 space-y-6">
            <TrainingRunOverview run={run} questionnaire={questionnaire} />
            {questionnaireQuery.isError ? (
              <div role="alert" className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Decision names could not be loaded.
                </p>
                <Button
                  variant="outline"
                  disabled={questionnaireQuery.isFetching}
                  onClick={() => void questionnaireQuery.refetch()}
                >
                  Retry questionnaire
                </Button>
              </div>
            ) : (
              !questionnaire && (
                <Skeleton
                  aria-label="Loading decision names"
                  className="h-16 w-full"
                />
              )
            )}
          </TabsContent>
          <TabsContent value="report" className="min-w-0 space-y-8">
            {run.status !== 'SUCCEEDED' ? (
              <p role="status" className="text-sm text-muted-foreground">
                {run.status === 'QUEUED' || run.status === 'RUNNING'
                  ? 'The report will be available when training finishes.'
                  : 'No completed report is available for this run.'}
              </p>
            ) : (
              <>
                {questionnaireQuery.isError || baseQuery.isError ? (
                  <div role="alert" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      The questionnaire or original model could not be loaded.
                      Historical comparisons are unavailable.
                    </p>
                    <Button
                      variant="outline"
                      disabled={
                        questionnaireQuery.isFetching || baseQuery.isFetching
                      }
                      onClick={() => {
                        void questionnaireQuery.refetch();
                        void baseQuery.refetch();
                      }}
                    >
                      Retry comparison
                    </Button>
                  </div>
                ) : !questionnaire || !base ? (
                  <div
                    role="status"
                    aria-label="Loading training report"
                    className="space-y-6"
                  >
                    <Skeleton className="h-48 w-full" />
                    <Skeleton className="h-48 w-full" />
                  </div>
                ) : (
                  <>
                    {run.proposedFormula ? (
                      <TrainingFormulaComparison
                        questionnaire={questionnaire}
                        base={base}
                        result={run.proposedFormula}
                      />
                    ) : (
                      <section className="space-y-3">
                        <h2 className="text-lg font-semibold">
                          Formula comparison
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          The original training formula is unavailable.
                        </p>
                      </section>
                    )}
                    {report ? (
                      <TrainingModelEvaluation
                        report={report}
                        questionnaire={questionnaire}
                      />
                    ) : (
                      <section className="space-y-3 border-t pt-8">
                        <h2 className="text-lg font-semibold">
                          Model evaluation
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          The evaluation report is unavailable.
                        </p>
                      </section>
                    )}
                  </>
                )}
              </>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
