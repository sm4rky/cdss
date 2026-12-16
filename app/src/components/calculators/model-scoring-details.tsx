import type {
  Model,
  Questionnaire,
} from '@/schemas/calculator-management.schema';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const types = {
  YES_NO: 'Yes / No',
  SINGLE_SELECT: 'Single select',
  MULTI_SELECT: 'Multiple select',
  NUMBER: 'Number',
};
const methods = {
  YES_NO: 'Yes / No',
  SINGLE_OPTION: 'Single option',
  SUM_SELECTED: 'Sum selected',
  ANY_SELECTED: 'Any selected',
};
// Decimal strings remain strings: do not round option weights through a JS number.
function decimal(value: string) {
  return value.includes('.')
    ? value.replace(/0+$/, '').replace(/\.$/, '')
    : value;
}

export function ModelScoringDetails({
  questionnaire,
  model,
}: {
  questionnaire: Questionnaire;
  model: Model;
}) {
  const questionRules = new Map(
    model.questionRules.map((rule) => [rule.questionId, rule]),
  );
  const decisionRules = new Map(
    model.decisionRules.map((rule) => [rule.decisionOptionId, rule]),
  );
  return (
    <div className="space-y-8">
      <section aria-labelledby="model-questions-heading" className="space-y-4">
        <h2 id="model-questions-heading" className="text-base font-semibold">
          Question scoring{' '}
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {questionnaire.questions.length}
          </span>
        </h2>
        <ol className="divide-y">
          {[...questionnaire.questions]
            .sort((a, b) => a.position - b.position)
            .map((question) => {
              const rule = questionRules.get(question.id);
              const weightedOptions =
                rule?.scoringMethod === 'SINGLE_OPTION' ||
                rule?.scoringMethod === 'SUM_SELECTED';
              const optionRules = new Map(
                rule?.optionRules.map((option) => [
                  option.questionOptionId,
                  option.weight,
                ]),
              );
              return (
                <li key={question.id} className="flex gap-4 py-6 first:pt-0">
                  <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">
                    {question.position}.
                  </span>
                  <div className="min-w-0 flex-1 space-y-4">
                    <div className="flex flex-col justify-between gap-4 lg:flex-row">
                      <div className="min-w-0 space-y-2">
                        <h3 className="text-sm font-medium leading-6 break-words">
                          {question.prompt}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {types[question.type]}
                        </p>
                      </div>
                      {rule ? (
                        <dl className="grid shrink-0 grid-cols-2 gap-x-8 gap-y-2 text-sm lg:w-72">
                          <div className="space-y-1">
                            <dt className="text-xs text-muted-foreground">
                              Weight
                            </dt>
                            <dd className="font-medium tabular-nums">
                              {decimal(rule.weight)}%
                            </dd>
                          </div>
                          <div className="space-y-1">
                            <dt className="text-xs text-muted-foreground">
                              Method
                            </dt>
                            <dd>{methods[rule.scoringMethod]}</dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Scoring not configured
                        </p>
                      )}
                    </div>
                    {!!question.options.length && (
                      <div>
                        {weightedOptions ? (
                          <Table
                            aria-label={`Options for question ${question.position}`}
                          >
                            <TableHeader className="bg-muted/40">
                              <TableRow>
                                <TableHead>Option</TableHead>
                                <TableHead className="w-40 text-right">
                                  Option weight
                                </TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {[...question.options]
                                .sort((a, b) => a.position - b.position)
                                .map((option) => {
                                  const weight = optionRules.get(option.id);
                                  return (
                                    <TableRow key={option.id}>
                                      <TableCell className="whitespace-normal break-words">
                                        {option.label}
                                      </TableCell>
                                      <TableCell className="text-right tabular-nums">
                                        {weight === undefined ? (
                                          <span className="text-xs text-muted-foreground">
                                            Not configured
                                          </span>
                                        ) : (
                                          `${decimal(weight)}%`
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                            </TableBody>
                          </Table>
                        ) : (
                          <ol
                            aria-label={`Options for question ${question.position}`}
                            className="space-y-2 text-sm"
                          >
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
                    )}
                  </div>
                </li>
              );
            })}
        </ol>
        {!questionnaire.questions.length && (
          <p className="text-sm text-muted-foreground">
            No questions in this questionnaire.
          </p>
        )}
      </section>
      <section
        aria-labelledby="model-decisions-heading"
        className="space-y-4 border-t pt-6"
      >
        <h2 id="model-decisions-heading" className="text-base font-semibold">
          Decision thresholds{' '}
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {questionnaire.decisionOptions.length}
          </span>
        </h2>
        <ol aria-label="Decision thresholds" className="divide-y">
          {[...questionnaire.decisionOptions]
            .sort((a, b) => a.position - b.position)
            .map((decision) => {
              const rule = decisionRules.get(decision.id);
              return (
                <li key={decision.id} className="flex gap-4 py-4 first:pt-0">
                  <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">
                    {decision.position}.
                  </span>
                  <div className="min-w-0 space-y-1 text-sm">
                    <p className="font-medium break-words">{decision.label}</p>
                    <p className="text-muted-foreground">
                      {rule ? (
                        <>
                          Minimum score:{' '}
                          <span className="text-foreground tabular-nums">
                            {decimal(rule.minScore)}
                          </span>
                        </>
                      ) : (
                        'Not configured'
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
        </ol>
        {!questionnaire.decisionOptions.length && (
          <p className="text-sm text-muted-foreground">
            No decisions in this questionnaire.
          </p>
        )}
      </section>
    </div>
  );
}
