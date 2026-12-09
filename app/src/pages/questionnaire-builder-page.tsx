import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import {
  useCalculator,
  useQuestionnaire,
} from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { QuestionnaireEditor } from '@/components/calculators/questionnaire-editor';
import { Button } from '@/components/ui/button';

export function QuestionnaireBuilderPage() {
  const { id = '', versionId = '' } = useParams();
  const valid =
    z.uuid().safeParse(id).success && z.uuid().safeParse(versionId).success;
  const calculator = useCalculator(valid ? id : '');
  const questionnaire = useQuestionnaire(
    valid ? id : '',
    valid ? versionId : '',
  );
  const error = questionnaire.error ?? calculator.error;
  const failure = error ? getCalculatorApiError(error) : null;
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8 sm:py-8">
      {!valid || failure?.status === 404 ? (
        <h1 className="text-2xl font-semibold">Questionnaire not found</h1>
      ) : failure ? (
        <div role="alert" className="space-y-3">
          <h1 className="text-2xl font-semibold">
            Unable to load questionnaire
          </h1>
          <p>
            {failure.status === 403
              ? 'Forbidden. Clinician access is required.'
              : failure.messages.join(' ')}
          </p>
          <Button
            variant="outline"
            disabled={questionnaire.isFetching || calculator.isFetching}
            onClick={() => {
              void questionnaire.refetch();
              void calculator.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : questionnaire.data && calculator.data ? (
        questionnaire.data.status === 'DRAFT' ? (
          <QuestionnaireEditor
            key={questionnaire.data.id}
            questionnaire={questionnaire.data}
          />
        ) : (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold">
              Questionnaire v{questionnaire.data.version} is Ready
            </h1>
            <p className="text-sm text-muted-foreground">
              This version is locked. Duplicate it as a new draft to make
              changes.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  to={`/calculators-management/${id}/versions/${versionId}`}
                />
              }
            >
              Back to questionnaire
            </Button>
          </div>
        )
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading questionnaire…
        </p>
      )}
    </div>
  );
}
