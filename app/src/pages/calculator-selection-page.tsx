import { useEffect, useRef, useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { useQueryClient } from '@tanstack/react-query';
import { assessmentKeys } from '@/hooks/use-assessments';
import { getAssessmentForm } from '@/api/assessments.api';
import { useAssessmentWorkflow } from '@/stores/assessment-workflow';
import { orderedQuestions, questionPath } from '@/lib/assessment-workflow';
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
  const auth = useAuth();
  const client = useQueryClient();
  const [isStarting, setIsStarting] = useState(false);
  const starting = useRef(false);
  const mounted = useRef(false);
  const pendingFormKey = useRef<readonly unknown[] | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pendingFormKey.current)
        void client.cancelQueries({ queryKey: pendingFormKey.current });
    };
  }, [client]);
  const [startError, setStartError] = useState<string | null>(null);
  async function startAssessment() {
    if (!selected || starting.current) return;
    starting.current = true;
    setIsStarting(true);
    setStartError(null);
    try {
      const subject = auth.isAuthenticated
        ? (auth.user?.profile.sub ?? 'pending')
        : 'anonymous';
      pendingFormKey.current = assessmentKeys.form(subject, selected.id);
      const data = await client.fetchQuery({
        queryKey: pendingFormKey.current,
        queryFn: ({ signal }) =>
          getAssessmentForm(
            auth.isAuthenticated ? auth.user?.access_token : undefined,
            selected.id,
            signal,
          ),
        staleTime: 0,
        retry: false,
      });
      if (!mounted.current) return;
      if (
        data.calculatorId !== selected.id ||
        data.calculatorVersionId !== selected.calculatorVersionId ||
        data.modelVersionId !== selected.modelVersionId
      ) {
        void calculators.refetch();
        setStartError(
          'The published calculator has changed. Please select the calculator again.',
        );
        return;
      }
      const questions = orderedQuestions(data);
      if (!questions.length) {
        setStartError(
          'This questionnaire has no questions. Please select another calculator.',
        );
        return;
      }
      const store = useAssessmentWorkflow.getState();
      if (store.active)
        client.removeQueries({
          queryKey: assessmentKeys.workflowForm(
            store.active.subject,
            store.active.calculatorId,
            store.active.workflowId,
          ),
        });
      const workflowId = store.start({
        subject,
        calculatorId: data.calculatorId,
        calculatorVersionId: data.calculatorVersionId,
        modelVersionId: data.modelVersionId,
        version: selected.version,
      });
      client.setQueryData(
        assessmentKeys.workflowForm(subject, selected.id, workflowId),
        data,
      );
      void navigate(
        questionPath(
          {
            calculatorId: selected.id,
            calculatorVersionId: selected.calculatorVersionId,
          },
          questions[0].position,
        ),
        { state: { modelVersionId: selected.modelVersionId } },
      );
    } catch {
      if (mounted.current)
        setStartError('Unable to load the questionnaire. Please try again.');
    } finally {
      pendingFormKey.current = null;
      starting.current = false;
      if (mounted.current) setIsStarting(false);
    }
  }
  const items = available.map((calculator) => ({
    value: calculator.id,
    label: `${calculator.name} v${calculator.version}`,
  }));

  return (
    <div className="flex flex-1 flex-col bg-background px-6 text-foreground">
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
            void startAssessment();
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
              disabled={!available.length || isStarting}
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
          {startError && (
            <p role="alert" className="text-sm text-destructive">
              {startError}
            </p>
          )}
          <Button
            type="submit"
            className="h-11 w-full"
            disabled={!selected || isStarting}
          >
            {isStarting ? 'Loading questionnaire...' : 'Start'}{' '}
            <ArrowRight aria-hidden="true" data-icon="inline-end" />
          </Button>
        </form>
      </section>
      <p className="mx-auto max-w-[480px] pb-6 text-center text-xs leading-5 text-muted-foreground">
        For clinical decision support, not a substitute for professional
        judgment.
      </p>
    </div>
  );
}
