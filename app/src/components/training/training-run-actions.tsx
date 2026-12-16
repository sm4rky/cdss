import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type { TrainingRunDetail } from '@/schemas/training.schema';
import {
  useAcceptTrainingRun,
  useCancelTrainingRun,
} from '@/hooks/use-training';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function TrainingRunActions({ run }: { run: TrainingRunDetail }) {
  const [action, setAction] = useState<'cancel' | 'save' | null>(null);
  const [failure, setFailure] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const accept = useAcceptTrainingRun(run.id);
  const cancel = useCancelTrainingRun(run.id);
  const navigate = useNavigate();
  const version = run.baseModelVersion.calculatorVersion;
  const path = (id: string) =>
    `/calculators-management/${version.calculatorId}/versions/${version.id}/models/${id}`;
  const active = run.status === 'QUEUED' || run.status === 'RUNNING';
  const label = action === 'cancel' ? 'Cancel training' : 'Create Model';
  async function submit() {
    if (!action || busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure('');
    try {
      if (action === 'cancel') {
        const result = await cancel.mutateAsync();
        toast.success(
          result.status === 'CANCELLED'
            ? 'Training cancelled'
            : 'Training already completed',
        );
      } else {
        const model = await accept.mutateAsync();
        toast.success(
          model.status === 'DRAFT'
            ? 'Model draft saved'
            : 'Model already confirmed',
        );
        navigate(path(model.id));
      }
      setAction(null);
    } catch (cause) {
      setFailure(getCalculatorApiError(cause).messages.join(' '));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <>
      {active ? (
        <Button variant="outline" onClick={() => setAction('cancel')}>
          Cancel training
        </Button>
      ) : run.resultModel ? (
        <Button
          nativeButton={false}
          render={<Link to={path(run.resultModel.id)} />}
        >
          View model
        </Button>
      ) : run.status === 'SUCCEEDED' && run.proposedFormula ? (
        <Button onClick={() => setAction('save')}>Create Model</Button>
      ) : null}
      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open && !busy.current) {
            setAction(null);
            setFailure('');
          }
        }}
      >
        <DialogContent showCloseButton={!pending}>
          <DialogHeader>
            <DialogTitle>
              {action === 'cancel'
                ? 'Cancel training?'
                : 'Save training result as a draft?'}
            </DialogTitle>
            <DialogDescription>
              {action === 'cancel'
                ? 'The backend will stop accepting results from this run. A calculation already running in the worker may continue until it finishes.'
                : 'Create a draft linked to this run and its base model. Review, edit and confirm it through model management. This does not publish the model or change the historical report.'}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            aria-busy={pending}
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {failure && (
              <p role="alert" className="text-sm text-destructive">
                {failure}
              </p>
            )}
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                disabled={pending}
                onClick={() => {
                  setAction(null);
                  setFailure('');
                }}
              >
                Keep reviewing
              </Button>
              <Button
                type="submit"
                disabled={pending}
                variant={action === 'cancel' ? 'destructive' : 'default'}
              >
                {pending ? 'Saving…' : label}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
