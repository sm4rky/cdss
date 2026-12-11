import { useParams } from 'react-router-dom';
import { z } from 'zod';
import { useCalculator } from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { CalculatorBreadcrumbs } from '@/components/calculators/calculator-breadcrumbs';
import { CalculatorNameForm } from '@/components/calculators/calculator-name-form';
import { CalculatorPublicationForm } from '@/components/calculators/calculator-publication-form';
import { QuestionnaireTable } from '@/components/calculators/questionnaire-table';
import { AssessmentStatistics } from '@/components/assessments/assessment-statistics';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function CalculatorDetailsPage() {
  const { id = '' } = useParams();
  const validId = z.uuid().safeParse(id).success;
  const query = useCalculator(validId ? id : '');
  const calculator = query.data;
  const failure = query.error ? getCalculatorApiError(query.error) : null;
  if (!validId || failure?.status === 404)
    return (
      <div className="px-4 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold">Calculator not found</h1>
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <div className="space-y-4">
        <CalculatorBreadcrumbs
          items={[
            {
              label: calculator
                ? `Calculator: ${calculator.name}`
                : 'Calculator',
            },
          ]}
        />
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight break-words">
            {calculator?.name ?? 'Calculator details'}
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            View and manage questionnaire versions for this calculator.
          </p>
        </header>
      </div>
      {failure ? (
        <div role="alert" className="space-y-3">
          <p>
            {failure.status === 403
              ? 'Forbidden. Clinician access is required.'
              : failure.messages.join(' ')}
          </p>
          <Button
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : calculator ? (
        <Tabs
          key={calculator.id}
          defaultValue="overview"
          className="min-w-0 gap-4"
        >
          <div className="min-w-0 overflow-x-auto border-b">
            <TabsList
              variant="line"
              className="gap-2 p-0 group-data-horizontal/tabs:h-12"
            >
              <TabsTrigger
                value="overview"
                className="h-12 flex-none rounded-none px-3"
              >
                Overview
              </TabsTrigger>
              <TabsTrigger
                value="questionnaire"
                className="h-12 flex-none rounded-none px-3"
              >
                Questionnaire
              </TabsTrigger>
              <TabsTrigger
                value="statistics"
                className="h-12 flex-none rounded-none px-3"
              >
                Statistics
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="overview" keepMounted className="space-y-4">
            <CalculatorNameForm calculator={calculator} />
            <CalculatorPublicationForm calculator={calculator} />
          </TabsContent>
          <TabsContent value="questionnaire" keepMounted>
            <QuestionnaireTable calculator={calculator} />
          </TabsContent>
          <TabsContent value="statistics" className="min-w-0 max-w-full">
            <AssessmentStatistics calculatorId={calculator.id} />
          </TabsContent>
        </Tabs>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading calculator…
        </p>
      )}
    </div>
  );
}
