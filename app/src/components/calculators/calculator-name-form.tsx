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

export function CalculatorNameForm({
  calculator,
}: {
  calculator: CalculatorDetail;
}) {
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
    } catch (cause) {
      const failure = getCalculatorApiError(cause);
      form.setError(failure.field === 'name' ? 'name' : 'root', {
        message: failure.messages.join(' '),
      });
    }
  });
  return (
    <form
      onSubmit={submit}
      className="max-w-xl space-y-3"
      aria-busy={rename.isPending}
    >
      <label
        htmlFor="calculator-detail-name"
        className="block text-base font-medium"
      >
        Name
      </label>
      <div className="flex flex-col items-start gap-3 sm:flex-row">
        <Input
          id="calculator-detail-name"
          className="h-10"
          {...form.register('name')}
          disabled={rename.isPending}
          aria-invalid={!!form.formState.errors.name}
          aria-describedby={error ? 'calculator-name-error' : undefined}
        />
        <Button
          type="submit"
          className="h-10 px-4"
          disabled={rename.isPending || !form.formState.isDirty}
        >
          {rename.isPending ? 'Saving…' : 'Save'}
        </Button>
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
    </form>
  );
}
