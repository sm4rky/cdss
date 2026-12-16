import { AssessmentSummaryFields } from '@/components/assessments/assessment-summary-fields';
import { QuestionnaireModels } from '@/components/calculators/questionnaire-models';
import { AssessmentStatistics } from '@/components/assessments/assessment-statistics';
import { useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  useCalculator,
  useConfirmQuestionnaire,
  useCreateQuestionnaire,
  useQuestionnaire,
} from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { CalculatorBreadcrumbs } from '@/components/calculators/calculator-breadcrumbs';
import { QuestionnairePublishDialog } from '@/components/calculators/questionnaire-publish-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const types = {
  YES_NO: 'Yes / No',
  SINGLE_SELECT: 'Single select',
  MULTI_SELECT: 'Multiple select',
  NUMBER: 'Number',
};
const timestamp = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'long',
});

export function QuestionnaireVersionPage() {
  const { id = '', versionId = '' } = useParams();
  const valid =
    z.uuid().safeParse(id).success && z.uuid().safeParse(versionId).success;
  const calculatorQuery = useCalculator(valid ? id : '');
  const query = useQuestionnaire(valid ? id : '', valid ? versionId : '');
  const questionnaire = query.data;
  const calculator = calculatorQuery.data;
  const duplicate = useCreateQuestionnaire(valid ? id : '');
  const confirm = useConfirmQuestionnaire(id, versionId);
  const confirming = useRef(false);
  const navigate = useNavigate();
  async function confirmQuestionnaire() {
    if (questionnaire?.status !== 'DRAFT' || confirming.current) return;
    confirming.current = true;
    try {
      await confirm.mutateAsync();
      toast.success('Questionnaire confirmed.');
    } catch (cause) {
      toast.error('Questionnaire could not be confirmed.', {
        description: getCalculatorApiError(cause).messages.join(' '),
      });
    } finally {
      confirming.current = false;
    }
  }
  async function duplicateAsDraft() {
    if (questionnaire?.status !== 'READY' || duplicate.isPending) return;
    try {
      const created = await duplicate.mutateAsync({
        sourceVersionId: questionnaire.id,
      });
      toast.success('Questionnaire duplicated as a new draft.');
      navigate(`/calculators-management/${id}/versions/${created.id}/edit`);
    } catch (cause) {
      toast.error('Questionnaire could not be duplicated.', {
        description: getCalculatorApiError(cause).messages.join(' '),
      });
    }
  }
  const failure = query.error
    ? getCalculatorApiError(query.error)
    : calculatorQuery.error
      ? getCalculatorApiError(calculatorQuery.error)
      : null;
  if (!valid || failure?.status === 404)
    return (
      <div className="px-4 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold">Questionnaire not found</h1>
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
              to: `/calculators-management/${id}`,
            },
            {
              label: questionnaire
                ? `Version: v${questionnaire.version}`
                : 'Version',
            },
          ]}
        />
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {questionnaire
              ? `Questionnaire v${questionnaire.version}`
              : 'Questionnaire details'}
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            Review questions, decisions, and scoring models.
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
            disabled={query.isFetching || calculatorQuery.isFetching}
            onClick={() => {
              void query.refetch();
              void calculatorQuery.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : questionnaire && calculator ? (
        <Tabs
          key={questionnaire.id}
          defaultValue="overview"
          className="min-w-0 gap-6"
        >
          <div className="min-w-0 overflow-x-auto border-b">
            <TabsList
              variant="line"
              className="gap-2 p-0 group-data-horizontal/tabs:h-12"
            >
              {['Overview', 'Models'].map((tab) => (
                <TabsTrigger
                  key={tab}
                  value={tab.toLowerCase()}
                  className="h-12 flex-none rounded-none px-3"
                >
                  {tab}
                </TabsTrigger>
              ))}
              {questionnaire.status === 'READY' && (
                <TabsTrigger
                  value="statistics"
                  className="h-12 flex-none rounded-none px-3"
                >
                  Statistics
                </TabsTrigger>
              )}
            </TabsList>
          </div>
          <TabsContent value="overview" keepMounted className="space-y-8">
            <section aria-labelledby="details-heading" className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 id="details-heading" className="text-base font-semibold">
                  Questionnaire details
                </h2>
                <div className="flex flex-wrap gap-2">
                  {questionnaire.status === 'DRAFT' && (
                    <>
                      <Button
                        variant="outline"
                        className="h-auto min-h-10 gap-2 px-4 py-2"
                        nativeButton={false}
                        disabled={confirm.isPending}
                        render={
                          <Link
                            to={`/calculators-management/${id}/versions/${versionId}/edit`}
                          />
                        }
                      >
                        <Pencil
                          className="size-4"
                          strokeWidth={1.5}
                          aria-hidden
                        />
                        Edit
                      </Button>
                      <Button
                        className="h-auto min-h-10 px-4 py-2"
                        disabled={confirm.isPending}
                        onClick={() => void confirmQuestionnaire()}
                      >
                        {confirm.isPending ? 'Confirming...' : 'Confirm'}
                      </Button>
                    </>
                  )}
                  {questionnaire.status === 'READY' && (
                    <Button
                      variant="outline"
                      className="h-auto min-h-10 gap-2 px-4 py-2"
                      disabled={duplicate.isPending}
                      onClick={() => void duplicateAsDraft()}
                    >
                      <Copy className="size-4" strokeWidth={1.5} aria-hidden />
                      {duplicate.isPending
                        ? 'Duplicating…'
                        : 'Duplicate as new draft'}
                    </Button>
                  )}
                  {questionnaire.status === 'READY' && (
                    <QuestionnairePublishDialog
                      calculator={calculator}
                      questionnaire={questionnaire}
                    />
                  )}
                </div>
              </div>
              <dl className="grid grid-cols-1 gap-x-8 gap-y-6 text-sm md:grid-cols-2">
                <div className="space-y-2">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd>
                    <Badge
                      variant={
                        questionnaire.status === 'READY'
                          ? 'success'
                          : 'secondary'
                      }
                    >
                      {questionnaire.status === 'READY' ? 'Ready' : 'Draft'}
                    </Badge>
                  </dd>
                </div>
                {calculator.publication?.calculatorVersionId ===
                  questionnaire.id && (
                  <div className="space-y-2">
                    <dt className="text-muted-foreground">Published model</dt>
                    <dd>
                      <Link
                        className="font-medium text-primary hover:underline"
                        to={`/calculators-management/${id}/versions/${versionId}/models/${calculator.publication.modelVersionId}`}
                      >
                        v{calculator.publication.modelVersion}
                      </Link>
                    </dd>
                  </div>
                )}
                <AssessmentSummaryFields summary={questionnaire.assessmentSummary} />
                {(
                  [
                    ['Created', questionnaire.createdAt],
                    ['Updated', questionnaire.updatedAt],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="space-y-2">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>
                      <time dateTime={value}>
                        {timestamp.format(new Date(value))}
                      </time>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <section
              aria-labelledby="questions-heading"
              className="space-y-4 border-t pt-6"
            >
              <h2 id="questions-heading" className="text-base font-semibold">
                Questions{' '}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {questionnaire.questions.length}
                </span>
              </h2>
              {questionnaire.questions.length ? (
                <ol className="divide-y">
                  {[...questionnaire.questions]
                    .sort((a, b) => a.position - b.position)
                    .map((question) => (
                      <li
                        key={question.id}
                        className="flex gap-4 py-5 first:pt-0"
                      >
                        <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">
                          {question.position}.
                        </span>
                        <div className="min-w-0 space-y-2">
                          <h3 className="text-sm leading-6 font-medium break-words">
                            {question.prompt}
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            {types[question.type]}
                          </p>
                          {!!question.options.length && (
                            <ol className="space-y-2 pt-2 text-sm">
                              {[...question.options]
                                .sort((a, b) => a.position - b.position)
                                .map((option) => (
                                  <li key={option.id} className="flex gap-3">
                                    <span className="shrink-0 text-muted-foreground tabular-nums">
                                      {option.position}.
                                    </span>
                                    <span className="min-w-0 break-words">
                                      {option.label}
                                    </span>
                                  </li>
                                ))}
                            </ol>
                          )}
                        </div>
                      </li>
                    ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No questions in this version.
                </p>
              )}
            </section>
            <section
              aria-labelledby="decisions-heading"
              className="space-y-4 border-t pt-6"
            >
              <h2 id="decisions-heading" className="text-base font-semibold">
                Decisions{' '}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {questionnaire.decisionOptions.length}
                </span>
              </h2>
              {questionnaire.decisionOptions.length ? (
                <ol className="divide-y">
                  {[...questionnaire.decisionOptions]
                    .sort((a, b) => a.position - b.position)
                    .map((decision) => (
                      <li
                        key={decision.id}
                        className="flex gap-4 py-5 text-sm first:pt-0"
                      >
                        <span className="w-6 shrink-0 text-muted-foreground tabular-nums">
                          {decision.position}.
                        </span>
                        <span className="min-w-0 break-words">
                          {decision.label}
                        </span>
                      </li>
                    ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No decisions in this version.
                </p>
              )}
            </section>
          </TabsContent>
          <TabsContent value="models" keepMounted>
            <QuestionnaireModels
              calculator={calculator}
              questionnaire={questionnaire}
            />
          </TabsContent>
          {questionnaire.status === 'READY' && (
            <TabsContent value="statistics" className="min-w-0 max-w-full">
              <AssessmentStatistics
                calculatorId={calculator.id}
                calculatorVersionId={questionnaire.id}
              />
            </TabsContent>
          )}
        </Tabs>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading questionnaire…
        </p>
      )}
    </div>
  );
}
