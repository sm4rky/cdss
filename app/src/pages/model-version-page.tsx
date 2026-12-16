import { useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Copy, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  useCalculator,
  useConfirmModel,
  useModel,
  useQuestionnaire,
} from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { CalculatorBreadcrumbs } from '@/components/calculators/calculator-breadcrumbs';
import { ModelOverview } from '@/components/calculators/model-overview';
import { ModelScoringDetails } from '@/components/calculators/model-scoring-details';
import { ModelPublishDialog } from '@/components/calculators/model-publish-dialog';
import { AssessmentStatistics } from '@/components/assessments/assessment-statistics';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function ModelVersionPage() {
  const { id = '', versionId = '', modelId = '' } = useParams();
  const valid = [id, versionId, modelId].every(
    (value) => z.uuid().safeParse(value).success,
  );
  const calculatorQuery = useCalculator(valid ? id : '');
  const questionnaireQuery = useQuestionnaire(
    valid ? id : '',
    valid ? versionId : '',
  );
  const query = useModel(
    valid ? id : '',
    valid ? versionId : '',
    valid ? modelId : '',
  );
  const calculator = calculatorQuery.data;
  const questionnaire = questionnaireQuery.data;
  const model = query.data;
  const confirm = useConfirmModel(id, versionId, modelId);
  const confirming = useRef(false);
  async function confirmModel() {
    if (model?.status !== 'DRAFT' || confirming.current) return;
    confirming.current = true;
    try {
      await confirm.mutateAsync();
      toast.success('Model confirmed.');
    } catch (cause) {
      toast.error('Model could not be confirmed.', {
        description: getCalculatorApiError(cause).messages.join(' '),
      });
    } finally {
      confirming.current = false;
    }
  }
  const errors = [query.error, questionnaireQuery.error, calculatorQuery.error]
    .filter(Boolean)
    .map(getCalculatorApiError);
  const failure = errors.find((error) => error.status === 404) ?? errors[0];
  const published = calculator?.publication?.modelVersionId === modelId;
  const modelPath = `/calculators-management/${id}/versions/${versionId}/models/${modelId}`;
  const fetching =
    query.isFetching ||
    questionnaireQuery.isFetching ||
    calculatorQuery.isFetching;
  if (!valid || failure?.status === 404)
    return (
      <div className="px-4 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold">Model not found</h1>
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <div className="space-y-4">
        <CalculatorBreadcrumbs
          items={[
            {
              label: calculator
                ? `Calculator: ${calculator.name}`
                : 'Calculator',
              to: `/calculators-management/${id}`,
            },
            {
              label: questionnaire
                ? `Version: v${questionnaire.version}`
                : 'Version',
              to: `/calculators-management/${id}/versions/${versionId}`,
            },
            { label: model ? `Model: v${model.version}` : 'Model' },
          ]}
        />
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {model ? `Model v${model.version}` : 'Model details'}
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            Review model details, question weights, and decision thresholds.
          </p>
        </header>
      </div>
      {failure ? (
        <div role="alert" className="space-y-3">
          <p>
            {failure.status === 403
              ? 'Forbidden. Clinician access is required.'
              : failure.messages.join(' ')}
          </p>
          <Button
            variant="outline"
            disabled={fetching}
            onClick={() => {
              void query.refetch();
              void questionnaireQuery.refetch();
              void calculatorQuery.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : model && questionnaire && calculator ? (
        <Tabs key={model.id} defaultValue="overview" className="min-w-0 gap-6">
          <div className="min-w-0 overflow-x-auto border-b">
            <TabsList
              variant="line"
              className="gap-2 p-0 group-data-horizontal/tabs:h-12"
            >
              <TabsTrigger
                value="overview"
                className="h-12 flex-none rounded-none px-3"
              >
                Overview
              </TabsTrigger>
              {model.status === 'READY' && (
                <TabsTrigger
                  value="statistics"
                  className="h-12 flex-none rounded-none px-3"
                >
                  Statistics
                </TabsTrigger>
              )}
            </TabsList>
          </div>
          <TabsContent value="overview" keepMounted className="space-y-8">
            <ModelOverview
              calculatorId={id}
              questionnaire={questionnaire}
              model={model}
              published={published}
              actions={
                <>
                  {model.status === 'DRAFT' && (
                    <>
                      <Button
                        variant="outline"
                        className="h-auto min-h-10 gap-2 px-4 py-2"
                        nativeButton={false}
                        disabled={confirm.isPending}
                        render={<Link to={`${modelPath}/edit`} />}
                      >
                        <Pencil
                          className="size-4"
                          strokeWidth={1.5}
                          aria-hidden
                        />
                        Edit
                      </Button>
                      <Button
                        className="h-auto min-h-10 gap-2 px-4 py-2"
                        disabled={confirm.isPending}
                        onClick={() => void confirmModel()}
                      >
                        {confirm.isPending ? 'Confirming...' : 'Confirm'}
                      </Button>
                    </>
                  )}
                  {model.status === 'READY' && model.source === 'MANUAL' && (
                    <Button
                      variant="outline"
                      className="h-auto min-h-10 gap-2 px-4 py-2"
                    >
                      <Copy className="size-4" strokeWidth={1.5} aria-hidden />
                      Duplicate as new draft
                    </Button>
                  )}
                  {model.status === 'READY' && (
                    <Button
                      variant="outline"
                      className="h-auto min-h-10 px-4 py-2"
                      disabled
                      title="Training is not available yet"
                    >
                      Train
                    </Button>
                  )}
                  {model.status === 'READY' &&
                    questionnaire.status === 'READY' &&
                    !published && (
                      <ModelPublishDialog
                        calculatorId={id}
                        questionnaireVersion={questionnaire.version}
                        model={model}
                      />
                    )}
                </>
              }
            />
            <div className="border-t pt-6">
              <ModelScoringDetails
                questionnaire={questionnaire}
                model={model}
              />
            </div>
          </TabsContent>
          {model.status === 'READY' && (
            <TabsContent value="statistics" className="min-w-0 max-w-full">
              <AssessmentStatistics
                calculatorId={calculator.id}
                calculatorVersionId={questionnaire.id}
                modelVersionId={model.id}
              />
            </TabsContent>
          )}
        </Tabs>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading model…
        </p>
      )}
    </div>
  );
}
