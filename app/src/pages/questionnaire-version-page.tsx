import { Link, useNavigate, useParams } from 'react-router-dom';
import { CircleCheck, Copy, MoreHorizontal, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  useCalculator,
  useCreateQuestionnaire,
  useQuestionnaire,
} from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { CalculatorBreadcrumbs } from '@/components/calculators/calculator-breadcrumbs';
import { DateWithTooltip } from '@/components/shared/date-with-tooltip';
import { QuestionnairePublishDialog } from '@/components/calculators/questionnaire-publish-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const types = {
  YES_NO: 'Yes / No',
  SINGLE_SELECT: 'Single select',
  MULTI_SELECT: 'Multiple select',
  NUMBER: 'Number',
};
const modelSources = {
  MANUAL: 'Manual',
  TRAINING: 'Training',
  TRAINING_EDITED: 'Training (edited)',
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
  const navigate = useNavigate();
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
        <Tabs key={questionnaire.id} defaultValue="overview" className="gap-6">
          <div className="border-b">
            <TabsList
              variant="line"
              className="gap-2 p-0 group-data-horizontal/tabs:h-12"
            >
              {['Overview', 'Models'].map((tab) => (
                <TabsTrigger
                  key={tab}
                  value={tab.toLowerCase()}
                  className="h-12 flex-none rounded-none px-3 after:bg-primary group-data-horizontal/tabs:after:bottom-0"
                >
                  {tab}
                </TabsTrigger>
              ))}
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
                    <Button
                      variant="outline"
                      className="h-auto min-h-10 gap-2 px-4 py-2"
                      nativeButton={false}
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
                    <Badge variant="secondary">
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
            <section aria-label="Model versions" className="space-y-4">
              <div className="flex justify-end">
                <Button>New model</Button>
              </div>
              <Table className="min-w-[880px]" aria-label="Model versions">
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    {[
                      'Version',
                      'Status',
                      'Publication',
                      'Source',
                      'Based on',
                      'Created',
                      'Updated',
                    ].map((label) => (
                      <TableHead key={label}>{label}</TableHead>
                    ))}
                    <TableHead className="w-12">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {questionnaire.modelVersions.map((model) => (
                    <TableRow key={model.id}>
                      <TableCell className="py-5">
                        <Link
                          className="font-medium text-primary hover:underline"
                          to={`/calculators-management/${id}/versions/${versionId}/models/${model.id}`}
                        >
                          v{model.version}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {model.status === 'READY' ? 'Ready' : 'Draft'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {calculator.publication?.modelVersionId ===
                          model.id && (
                          <span className="inline-flex">
                            <CircleCheck
                              className="size-4 text-green-600 dark:text-green-400"
                              strokeWidth={1.5}
                              aria-hidden
                            />
                            <span className="sr-only">Published</span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell>{modelSources[model.source]}</TableCell>
                      <TableCell>
                        {model.parentModelId
                          ? (() => {
                              const source = questionnaire.modelVersions.find(
                                (item) => item.id === model.parentModelId,
                              );
                              return source ? (
                                <Link
                                  className="font-medium text-primary hover:underline"
                                  to={`/calculators-management/${id}/versions/${versionId}/models/${source.id}`}
                                >
                                  v{source.version}
                                </Link>
                              ) : (
                                <span className="text-muted-foreground">
                                  Model unavailable
                                </span>
                              );
                            })()
                          : null}
                      </TableCell>
                      <TableCell>
                        <DateWithTooltip value={model.createdAt} />
                      </TableCell>
                      <TableCell>
                        <DateWithTooltip value={model.updatedAt} />
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Actions for model v${model.version}`}
                              />
                            }
                          >
                            <MoreHorizontal
                              className="size-4"
                              strokeWidth={1.5}
                              aria-hidden
                            />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem>Train</DropdownMenuItem>
                            <DropdownMenuItem>Duplicate model</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!questionnaire.modelVersions.length && (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="h-40 whitespace-normal text-center text-muted-foreground"
                      >
                        No models in this questionnaire version.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </section>
          </TabsContent>
        </Tabs>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading questionnaire…
        </p>
      )}
    </div>
  );
}
