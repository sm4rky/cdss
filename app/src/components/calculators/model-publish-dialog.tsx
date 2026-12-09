import { useState } from 'react';
import { toast } from 'sonner';
import { useCalculatorPublication } from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import type { Model } from '@/schemas/calculator-management.schema';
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

export function ModelPublishDialog({
  calculatorId,
  questionnaireVersion,
  model,
}: {
  calculatorId: string;
  questionnaireVersion: number;
  model: Model;
}) {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const publish = useCalculatorPublication(calculatorId);
  async function confirm() {
    if (publish.isPending || model.status !== 'READY') return;
    setFailure(null);
    try {
      await publish.mutateAsync({ modelVersionId: model.id });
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
        if (next) setFailure(null);
      }}
    >
      <DialogTrigger render={<Button className="h-auto min-h-10 px-4 py-2" />}>
        Publish
      </DialogTrigger>
      <DialogContent showCloseButton={!publish.isPending}>
        <DialogHeader>
          <DialogTitle>Publish model v{model.version}?</DialogTitle>
          <DialogDescription>
            Use this model with questionnaire v{questionnaireVersion} for
            assessments. This replaces the calculator’s current publication.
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
            <Button type="submit" disabled={publish.isPending}>
              {publish.isPending ? 'Publishing…' : 'Confirm'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
