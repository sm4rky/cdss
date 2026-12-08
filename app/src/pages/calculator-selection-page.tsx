import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { usePublicCalculators } from '@/hooks/use-public-calculators';

export function CalculatorSelectionPage() {
  const navigate = useNavigate();
  const calculators = usePublicCalculators();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const available = calculators.isSuccess ? calculators.data : [];
  const selected = available.find((calculator) => calculator.id === selectedId);
  const items = available.map((calculator) => ({
    value: calculator.id,
    label: `${calculator.name} v${calculator.version}`,
  }));

  return (
    <main className="flex min-h-svh flex-col bg-background px-6 text-foreground">
      <section
        aria-labelledby="calculator-heading"
        className="mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center py-12 text-center"
      >
        <h1
          id="calculator-heading"
          className="text-2xl font-semibold tracking-tight sm:text-3xl"
        >
          Clinical Decision Support
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">
          Select a calculator to begin a structured assessment and support your
          clinical decision-making.
        </p>
        <form
          className="mx-auto mt-8 grid w-full max-w-[400px] gap-3 text-left"
          onSubmit={(event) => {
            event.preventDefault();
            if (selected) {
              void navigate(
                `/calculators/${selected.id}/versions/${selected.calculatorVersionId}/questions/1`,
                {
                  state: { modelVersionId: selected.modelVersionId },
                },
              );
            }
          }}
        >
          <Label htmlFor="calculator">Calculator</Label>
          {calculators.isPending ? (
            <div role="status" aria-label="Loading calculators">
              <Skeleton className="h-11 w-full" />
            </div>
          ) : (
            <Select
              items={items}
              value={selected?.id ?? null}
              onValueChange={setSelectedId}
              disabled={!available.length}
            >
              <SelectTrigger
                id="calculator"
                className="w-full data-[size=default]:h-11"
                aria-describedby={
                  calculators.isError || !available.length
                    ? 'calculator-status'
                    : undefined
                }
              >
                <SelectValue placeholder="Select a calculator" />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {calculators.isError ? (
            <div
              id="calculator-status"
              role="alert"
              className="text-sm text-muted-foreground"
            >
              <p>Failed to load calculators. Please try again.</p>
              <Button
                type="button"
                variant="link"
                className="h-11 px-0"
                disabled={calculators.isFetching}
                onClick={() => {
                  void calculators.refetch();
                }}
              >
                Retry
              </Button>
            </div>
          ) : calculators.isSuccess && !available.length ? (
            <p
              id="calculator-status"
              role="status"
              className="text-sm text-muted-foreground"
            >
              No published calculators are currently available.
            </p>
          ) : null}
          <Button type="submit" className="h-11 w-full" disabled={!selected}>
            Start <ArrowRight aria-hidden="true" data-icon="inline-end" />
          </Button>
        </form>
      </section>
      <p className="mx-auto max-w-[480px] pb-6 text-center text-xs leading-5 text-muted-foreground">
        For clinical decision support, not a substitute for professional
        judgment.
      </p>
    </main>
  );
}
