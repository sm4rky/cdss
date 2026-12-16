import type {
  Model,
  Questionnaire,
  ScoringRequest,
} from '@/schemas/calculator-management.schema';
import {
  createWeightGroup,
  displayedPercentages,
} from '@/components/calculators/relative-weights';
import { usesOptions } from '@/components/calculators/model-scoring-form';
import {
  decimalChange,
  decimalText,
  decimalTotal,
} from '@/components/training/training-details-data';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

function Change({
  before,
  after,
  suffix = '',
}: {
  before?: string;
  after?: string;
  suffix?: string;
}) {
  const change = decimalChange(before, after);
  return (
    <span
      className={
        change.direction === 'same' || change.direction === 'missing'
          ? 'text-muted-foreground'
          : ''
      }
    >
      {change.text}
      {change.direction === 'increase' || change.direction === 'decrease'
        ? suffix
        : ''}
    </span>
  );
}
function optionValues(
  question: Questionnaire['questions'][number],
  rule: ScoringRequest['questionRules'][number],
) {
  const rules = new Map(
    rule.optionRules.map((option) => [option.questionOptionId, option.weight]),
  );
  const options = [...question.options].sort((a, b) => a.position - b.position);
  const shares = displayedPercentages(
    createWeightGroup(
      options.map((o) => ({ id: o.id, weight: rules.get(o.id) ?? '' })),
      false,
    ),
  );
  return new Map(
    options.map((o, i) => [
      o.id,
      { weight: rules.get(o.id), share: shares[i] || undefined },
    ]),
  );
}
export function TrainingFormulaComparison({
  questionnaire,
  base,
  result,
}: {
  questionnaire: Questionnaire;
  base: Model;
  result: ScoringRequest;
}) {
  const questions = [...questionnaire.questions].sort(
    (a, b) => a.position - b.position,
  );
  const decisions = [...questionnaire.decisionOptions].sort(
    (a, b) => a.position - b.position,
  );
  const baseQuestions = new Map(
    base.questionRules.map((r) => [r.questionId, r]),
  );
  const resultQuestions = new Map(
    result.questionRules.map((r) => [r.questionId, r]),
  );
  const baseDecisions = new Map(
    base.decisionRules.map((r) => [r.decisionOptionId, r.minScore]),
  );
  const resultDecisions = new Map(
    result.decisionRules.map((r) => [r.decisionOptionId, r.minScore]),
  );
  const baseTotal = decimalTotal(
    questions.map((q) => baseQuestions.get(q.id)?.weight),
  );
  const resultTotal = decimalTotal(
    questions.map((q) => resultQuestions.get(q.id)?.weight),
  );
  const optionQuestions = questions.flatMap((q) => {
    const a = baseQuestions.get(q.id),
      b = resultQuestions.get(q.id);
    return q.options.length &&
      a &&
      b &&
      usesOptions(a.scoringMethod) &&
      usesOptions(b.scoringMethod)
      ? [{ question: q, base: optionValues(q, a), result: optionValues(q, b) }]
      : [];
  });
  const value = (v: string | undefined, suffix = '') =>
    v === undefined ? (
      <span className="text-muted-foreground">Unavailable</span>
    ) : (
      `${decimalText(v)}${suffix}`
    );
  return (
    <section
      aria-labelledby="training-formula-heading"
      className="min-w-0 space-y-6"
    >
      <h2 id="training-formula-heading" className="text-lg font-semibold">
        Formula comparison
      </h2>
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Question weights</h3>
        <Table aria-label="Question weight comparison">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>Question</TableHead>
              <TableHead className="text-right">Base model</TableHead>
              <TableHead className="text-right">Training result</TableHead>
              <TableHead className="text-right">Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {questions.map((q) => {
              const a = baseQuestions.get(q.id)?.weight,
                b = resultQuestions.get(q.id)?.weight;
              return (
                <TableRow key={q.id}>
                  <TableCell className="min-w-52 whitespace-normal leading-6 break-words">
                    <span className="mr-2 text-muted-foreground tabular-nums">
                      {q.position}.
                    </span>
                    {q.prompt}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {value(a, '%')}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {value(b, '%')}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Change before={a} after={b} suffix=" pp" />
                  </TableCell>
                </TableRow>
              );
            })}
            {questions.length > 0 && (
              <TableRow className="font-medium">
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">
                  {value(baseTotal ?? undefined, '%')}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {value(resultTotal ?? undefined, '%')}
                </TableCell>
                <TableCell />
              </TableRow>
            )}
          </TableBody>
        </Table>
        {questions.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No questions in this questionnaire
          </p>
        )}
      </div>
      {optionQuestions.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium">Option weights</h3>
          <p className="text-xs text-muted-foreground">
            Weights are relative within each question. Percentages show their
            share of the question's option weights.
          </p>
          <div className="divide-y">
            {optionQuestions.map(({ question, base: a, result: b }) => (
              <details key={question.id} className="py-4 first:pt-0">
                <summary className="cursor-pointer text-sm font-medium leading-6 break-words focus-visible:outline-ring">
                  {question.position}. {question.prompt}
                </summary>
                <div className="pt-3">
                  <Table
                    aria-label={`Option weights for question ${question.position}`}
                  >
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead>Option</TableHead>
                        <TableHead className="text-right">Base model</TableHead>
                        <TableHead className="text-right">
                          Training result
                        </TableHead>
                        <TableHead className="text-right">
                          Share change
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...question.options]
                        .sort((x, y) => x.position - y.position)
                        .map((o) => (
                          <TableRow key={o.id}>
                            <TableCell className="min-w-40 whitespace-normal break-words">
                              {o.label}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {value(a.get(o.id)?.weight)}
                              {a.get(o.id)?.share !== undefined && (
                                <span className="ml-2 text-xs text-muted-foreground">
                                  ({a.get(o.id)?.share}%)
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {value(b.get(o.id)?.weight)}
                              {b.get(o.id)?.share !== undefined && (
                                <span className="ml-2 text-xs text-muted-foreground">
                                  ({b.get(o.id)?.share}%)
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              <Change
                                before={a.get(o.id)?.share}
                                after={b.get(o.id)?.share}
                                suffix=" pp"
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </div>
              </details>
            ))}
          </div>
        </div>
      )}
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Decision thresholds</h3>
        <Table aria-label="Decision threshold comparison">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>Decision</TableHead>
              <TableHead className="text-right">Base minimum</TableHead>
              <TableHead className="text-right">Result minimum</TableHead>
              <TableHead className="text-right">Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {decisions.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="min-w-40 whitespace-normal break-words">
                  {d.label}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {value(baseDecisions.get(d.id))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {value(resultDecisions.get(d.id))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Change
                    before={baseDecisions.get(d.id)}
                    after={resultDecisions.get(d.id)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
