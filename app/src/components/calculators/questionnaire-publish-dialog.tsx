import { useState } from 'react';
import { toast } from 'sonner';
import { useCalculatorPublication } from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import type {
  CalculatorDetail,
  Questionnaire,
} from '@/schemas/calculator-management.schema';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function QuestionnairePublishDialog({
  calculator,
  questionnaire,
}: {
  calculator: CalculatorDetail;
  questionnaire: Questionnaire;
}) {
  const [open, setOpen] = useState(false);
  const [modelId, setModelId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const publish = useCalculatorPublication(calculator.id);
  const items = questionnaire.modelVersions.map((model) => ({
    value: model.id,
    label: `v${model.version} · ${model.status === 'READY' ? 'Ready' : 'Draft'}`,
  }));
  const model = questionnaire.modelVersions.find((item) => item.id === modelId);
  const eligible =
    questionnaire.status === 'READY' &&
    model?.status === 'READY' &&
    modelId !== calculator.publication?.modelVersionId;

  async function confirm() {
    if (!eligible || !modelId || publish.isPending) return;
    setFailure(null);
    try {
      await publish.mutateAsync({ modelVersionId: modelId });
      toast.success('Calculator published.');
      setOpen(false);
    } catch (cause) {
      setFailure(getCalculatorApiError(cause).messages.join(' '));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (publish.isPending) return;
        setOpen(next);
        if (next) {
          setModelId(
            calculator.publication?.calculatorVersionId === questionnaire.id
              ? calculator.publication.modelVersionId
              : null,
          );
          setFailure(null);
        }
      }}
    >
      <DialogTrigger
        render={<Button className="h-auto min-h-10 px-4 py-2" />}
      >
        Publish
      </DialogTrigger>
      <DialogContent showCloseButton={!publish.isPending}>
        <DialogHeader>
          <DialogTitle>
            Publish questionnaire v{questionnaire.version}
          </DialogTitle>
          <DialogDescription>
            Choose a Ready model to make it available for assessments. This
            replaces the calculator’s current publication.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-6"
          aria-busy={publish.isPending}
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          <div className="space-y-2">
            <label
              htmlFor="questionnaire-publish-model"
              className="block text-sm font-medium"
            >
              Model
            </label>
            <Select
              items={items}
              value={modelId}
              disabled={publish.isPending || questionnaire.status !== 'READY'}
              onValueChange={(value) => {
                setModelId(value);
                setFailure(null);
              }}
            >
              <SelectTrigger
                id="questionnaire-publish-model"
                className="w-full"
                aria-describedby="questionnaire-publish-help"
              >
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent>
                {items.map((item, index) => (
                  <SelectItem
                    key={item.value}
                    value={item.value}
                    disabled={
                      questionnaire.modelVersions[index].status !== 'READY'
                    }
                  >
                    {item.label}
                  </SelectItem>
                ))}
                {!items.length && (
                  <p className="px-3 py-2 text-sm text-muted-foreground">
                    No models available.
                  </p>
                )}
              </SelectContent>
            </Select>
            <p
              id="questionnaire-publish-help"
              className="text-xs text-muted-foreground"
            >
              {questionnaire.status !== 'READY'
                ? 'This questionnaire must be Ready before publishing.'
                : !questionnaire.modelVersions.some(
                      (item) => item.status === 'READY',
                    )
                  ? 'No Ready models available for this questionnaire.'
                  : modelId === calculator.publication?.modelVersionId
                    ? 'This model is currently published.'
                    : 'Only Ready models can be published.'}
            </p>
          </div>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={publish.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!eligible || publish.isPending}>
              {publish.isPending ? 'Publishing…' : 'Confirm'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
