import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import { useModel, useQuestionnaire } from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { ModelScoringEditor } from '@/components/calculators/model-scoring-editor';
import { Button } from '@/components/ui/button';

export function ModelWeightEditorPage() {
  const { id = '', versionId = '', modelId = '' } = useParams();
  const valid = [id, versionId, modelId].every(
    (value) => z.uuid().safeParse(value).success,
  );
  const model = useModel(
    valid ? id : '',
    valid ? versionId : '',
    valid ? modelId : '',
  );
  const questionnaire = useQuestionnaire(
    valid ? id : '',
    valid ? versionId : '',
  );
  const failures = [model.error, questionnaire.error]
    .filter(Boolean)
    .map(getCalculatorApiError);
  const failure = failures.find((item) => item.status === 404) ?? failures[0];
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8 sm:py-8">
      {!valid || failure?.status === 404 ? (
        <h1 className="text-2xl font-semibold">Model not found</h1>
      ) : failure ? (
        <div role="alert" className="space-y-3">
          <h1 className="text-2xl font-semibold">Unable to load model</h1>
          <p>
            {failure.status === 403
              ? 'Forbidden. Clinician access is required.'
              : failure.messages.join(' ')}
          </p>
          <Button
            variant="outline"
            disabled={model.isFetching || questionnaire.isFetching}
            onClick={() => {
              void model.refetch();
              void questionnaire.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : model.data && questionnaire.data ? (
        model.data.status === 'DRAFT' &&
        questionnaire.data.status === 'READY' ? (
          <ModelScoringEditor
            key={model.data.id}
            model={model.data}
            questionnaire={questionnaire.data}
          />
        ) : (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold">
              {model.data.status === 'READY'
                ? `Model v${model.data.version} is Ready`
                : 'Questionnaire is not Ready'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {model.data.status === 'READY'
                ? 'This model is locked and cannot be edited.'
                : 'Confirm the questionnaire before configuring scoring.'}
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  to={`/calculators-management/${id}/versions/${versionId}/models/${modelId}`}
                />
              }
            >
              Back to model
            </Button>
          </div>
        )
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading model…
        </p>
      )}
    </div>
  );
}
