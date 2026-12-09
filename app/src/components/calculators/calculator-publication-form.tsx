import { useState } from 'react';
import { toast } from 'sonner';
import {
  useCalculatorPublication,
  useQuestionnaire,
} from '@/hooks/use-calculator-management';
import type { CalculatorDetail } from '@/schemas/calculator-management.schema';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function CalculatorPublicationForm({
  calculator,
}: {
  calculator: CalculatorDetail;
}) {
  const [questionnaireId, setQuestionnaireId] = useState<string | null>(
    calculator.publication?.calculatorVersionId ?? null,
  );
  const [modelId, setModelId] = useState<string | null>(
    calculator.publication?.modelVersionId ?? null,
  );
  const [failure, setFailure] = useState<ReturnType<
    typeof getCalculatorApiError
  > | null>(null);
  const questionnaire = useQuestionnaire(calculator.id, questionnaireId ?? '');
  const publish = useCalculatorPublication(calculator.id);
  const version = calculator.versions.find((v) => v.id === questionnaireId);
  const models = questionnaire.data?.modelVersions ?? [];
  const model = models.find((m) => m.id === modelId);
  const selectedIsPublished = modelId === calculator.publicModelVersionId;
  const eligible =
    version?.status === 'READY' &&
    model?.status === 'READY' &&
    questionnaire.isSuccess &&
    !questionnaire.isFetching;
  async function save(selected: string | null) {
    if (publish.isPending) return;
    setFailure(null);
    try {
      await publish.mutateAsync({ modelVersionId: selected });
      toast.success(
        selected ? 'Calculator published.' : 'Calculator unpublished.',
      );
    } catch (cause) {
      const error = getCalculatorApiError(cause);
      setFailure(error);
      toast.error('Publication could not be updated.');
    }
  }
  const questionnaireItems = calculator.versions.map((v) => ({
    value: v.id,
    label: `v${v.version} · ${v.status === 'READY' ? 'Ready' : 'Draft'}`,
  }));
  const modelItems = models.map((m) => ({
    value: m.id,
    label: `v${m.version} · ${m.status === 'READY' ? 'Ready' : 'Draft'}`,
  }));
  return (
    <section
      aria-labelledby="publication-heading"
      className="space-y-4 border-t pt-4"
    >
      <div className="space-y-2">
        <h2 id="publication-heading" className="text-base font-medium">
          Publication
        </h2>
        <p className="text-sm text-muted-foreground">
          Choose a Ready questionnaire and scoring model to publish.
        </p>
      </div>
      <form
        className="max-w-xl space-y-5"
        aria-busy={publish.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (eligible && modelId && !selectedIsPublished) void save(modelId);
        }}
      >
        <div className="space-y-2">
          <label
            htmlFor="publication-questionnaire"
            className="block text-sm font-medium"
          >
            Questionnaire
          </label>
          <Select
            items={questionnaireItems}
            value={questionnaireId}
            disabled={publish.isPending}
            onValueChange={(value) => {
              setQuestionnaireId(value);
              setModelId(null);
              setFailure(null);
            }}
          >
            <SelectTrigger
              id="publication-questionnaire"
              className="w-full data-[size=default]:h-10"
              aria-describedby={
                calculator.versions.length ? undefined : 'questionnaire-empty'
              }
            >
              <SelectValue placeholder="Select questionnaire" />
            </SelectTrigger>
            <SelectContent>
              {calculator.versions.length ? (
                questionnaireItems.map((item, i) => (
                  <SelectItem
                    key={item.value}
                    value={item.value}
                    disabled={calculator.versions[i].status !== 'READY'}
                  >
                    {item.label}
                  </SelectItem>
                ))
              ) : (
                <p className="px-3 py-2 text-sm text-muted-foreground">
                  No questionnaires available.
                </p>
              )}
            </SelectContent>
          </Select>
          {!calculator.versions.length && (
            <p
              id="questionnaire-empty"
              className="text-xs text-muted-foreground"
            >
              No questionnaires available.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <label
            htmlFor="publication-model"
            className="block text-sm font-medium"
          >
            Model
          </label>
          <Select
            items={modelItems}
            value={modelId}
            disabled={
              !questionnaireId ||
              questionnaire.isPending ||
              !!questionnaire.error ||
              publish.isPending
            }
            onValueChange={(value) => {
              setModelId(value);
              setFailure(null);
            }}
          >
            <SelectTrigger
              id="publication-model"
              className="w-full data-[size=default]:h-10"
              aria-invalid={failure?.field === 'modelVersionId'}
              aria-describedby={failure ? 'publication-error' : undefined}
            >
              <SelectValue
                placeholder={
                  questionnaireId && questionnaire.isFetching
                    ? 'Loading models…'
                    : 'Select model'
                }
              />
            </SelectTrigger>
            <SelectContent>
              {modelItems.length ? (
                modelItems.map((item, i) => (
                  <SelectItem
                    key={item.value}
                    value={item.value}
                    disabled={models[i].status !== 'READY'}
                  >
                    {item.label}
                  </SelectItem>
                ))
              ) : (
                <p className="px-3 py-2 text-sm text-muted-foreground">
                  No models available.
                </p>
              )}
            </SelectContent>
          </Select>
          {questionnaireId && questionnaire.isSuccess && !models.length && (
            <p className="text-xs text-muted-foreground">
              No models available for this questionnaire.
            </p>
          )}
          {questionnaire.error && (
            <div role="alert" className="space-y-2 text-sm text-destructive">
              <p>
                {getCalculatorApiError(questionnaire.error).messages.join(' ')}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void questionnaire.refetch()}
                disabled={questionnaire.isFetching}
              >
                Retry models
              </Button>
            </div>
          )}
        </div>
        {failure && (
          <p
            id="publication-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {failure.messages.join(' ')}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            className="h-10 px-4"
            disabled={!eligible || selectedIsPublished || publish.isPending}
          >
            {publish.isPending ? 'Updating…' : 'Confirm'}
          </Button>
          {calculator.publication && (
            <Button
              type="button"
              variant="outline"
              className="h-10 px-4"
              disabled={publish.isPending}
              onClick={() => void save(null)}
            >
              Unpublish
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
