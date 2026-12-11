import { useState } from 'react';
import { Pencil } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { useRenameCalculator } from '@/hooks/use-calculator-management';
import {
  calculatorNameSchema,
  type CalculatorDetail,
  type CalculatorNameRequest,
} from '@/schemas/calculator-management.schema';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CalculatorRenameDialog({
  calculator,
}: {
  calculator: CalculatorDetail;
}) {
  const [open, setOpen] = useState(false);
  const rename = useRenameCalculator(calculator.id);
  const form = useForm<CalculatorNameRequest>({
    resolver: zodResolver(calculatorNameSchema),
    defaultValues: { name: calculator.name },
  });
  const error = form.formState.errors.name ?? form.formState.errors.root;
  const submit = form.handleSubmit(async (values) => {
    if (rename.isPending) return;
    form.clearErrors('root');
    try {
      const saved = await rename.mutateAsync(values);
      form.reset({ name: saved.name });
      toast.success('Calculator name saved.');
      setOpen(false);
    } catch (cause) {
      const failure = getCalculatorApiError(cause);
      form.setError(failure.field === 'name' ? 'name' : 'root', {
        message: failure.messages.join(' '),
      });
    }
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (rename.isPending) return;
        if (next) form.reset({ name: calculator.name });
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="outline"
            className="h-auto min-h-10 gap-2 px-4 py-2"
          />
        }
      >
        <Pencil className="size-4" strokeWidth={1.5} aria-hidden />
        Edit
      </DialogTrigger>
      <DialogContent showCloseButton={!rename.isPending}>
        <DialogHeader>
          <DialogTitle>Edit calculator</DialogTitle>
          <DialogDescription>Update the calculator name.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={submit}
          className="space-y-6"
          aria-busy={rename.isPending}
        >
          <div className="space-y-2">
            <label
              htmlFor="calculator-detail-name"
              className="block text-sm font-medium"
            >
              Name
            </label>

            <Input
              id="calculator-detail-name"
              className="h-10"
              {...form.register('name')}
              disabled={rename.isPending}
              aria-invalid={!!form.formState.errors.name}
              aria-describedby={error ? 'calculator-name-error' : undefined}
            />
          </div>
          {error && (
            <p
              id="calculator-name-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {error.message}
            </p>
          )}
          <DialogFooter className="pt-0">
            <Button
              type="button"
              variant="outline"
              disabled={rename.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={rename.isPending || !form.formState.isDirty}
            >
              {rename.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
