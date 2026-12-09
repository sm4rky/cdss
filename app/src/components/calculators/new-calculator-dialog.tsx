import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { useCreateCalculator } from '@/hooks/use-calculator-management';
import {
  calculatorNameSchema,
  type CalculatorNameRequest,
} from '@/schemas/calculator-management.schema';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from '@/components/ui/dialog';

export function NewCalculatorDialog() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const create = useCreateCalculator();
  const form = useForm<CalculatorNameRequest>({
    resolver: zodResolver(calculatorNameSchema),
    defaultValues: { name: '' },
  });
  const submit = form.handleSubmit(async (values) => {
    if (create.isPending) return;
    form.clearErrors('root');
    try {
      const calculator = await create.mutateAsync(values);
      toast.success('Calculator created.');
      navigate(`/calculators-management/${calculator.id}`);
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
      onOpenChange={(nextOpen) => {
        if (create.isPending) return;
        if (nextOpen) {
          form.reset();
          create.reset();
        }
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger render={<Button />}>New calculator</DialogTrigger>
      <DialogContent className="p-6 sm:max-w-[480px]">
        <form onSubmit={submit} aria-busy={create.isPending}>
          <DialogHeader className="mb-6 pr-8">
            <DialogTitle className="text-xl leading-7 font-semibold tracking-tight">
              New calculator
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <label
              htmlFor="calculator-name"
              className="block text-sm font-medium"
            >
              Name
            </label>
            <Input
              id="calculator-name"
              className="h-10 px-3"
              autoComplete="off"
              disabled={create.isPending}
              {...form.register('name')}
              aria-invalid={!!form.formState.errors.name}
              aria-describedby={
                form.formState.errors.name ? 'calculator-name-error' : undefined
              }
            />
            {form.formState.errors.name && (
              <p
                id="calculator-name-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {form.formState.errors.name.message}
              </p>
            )}
          </div>
          {form.formState.errors.root && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {form.formState.errors.root.message}
            </p>
          )}
          <DialogFooter className="-mx-6 mt-8 -mb-6 bg-muted/20 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              className="h-10 px-4"
              disabled={create.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-10 px-4"
              disabled={create.isPending}
            >
              {create.isPending ? 'Creating…' : 'Create calculator'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
