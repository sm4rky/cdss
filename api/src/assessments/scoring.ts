import {
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { Prisma } from '@/generated/prisma/client';
import type { AnswerDto } from '@/assessments/assessment.dto';
export const executionInclude = {
  calculatorVersion: {
    include: {
      calculator: true,
      questions: {
        orderBy: { position: 'asc' },
        include: { options: { orderBy: { position: 'asc' } } },
      },
      decisionOptions: { orderBy: { position: 'asc' } },
    },
  },
  questionScoringRules: { include: { optionScoringRules: true } },
  decisionScoringRules: true,
} satisfies Prisma.ModelVersionInclude;
export type ExecutionModel = Prisma.ModelVersionGetPayload<{
  include: typeof executionInclude;
}>;
export type ValidAnswers = Map<string, boolean | string | string[]>;
function config(message: string): never {
  throw new InternalServerErrorException({
    code: 'MODEL_CONFIGURATION_ERROR',
    message,
  });
}
export function validateAnswers(
  model: ExecutionModel,
  answers: AnswerDto[],
): ValidAnswers {
  const result: ValidAnswers = new Map();
  for (const { questionId, value } of answers) {
    const q = model.calculatorVersion.questions.find(
      (q) => q.id === questionId,
    );
    if (!q || result.has(questionId))
      throw new BadRequestException('Unknown or duplicate questionId.');
    if (q.type === 'NUMBER') config(`NUMBER scoring is unsupported: ${q.id}`);
    if (q.type === 'YES_NO') {
      if (typeof value !== 'boolean')
        throw new BadRequestException('YES_NO value must be boolean.');
      result.set(questionId, value);
    } else {
      const ids = q.type === 'SINGLE_SELECT' ? [value] : value;
      if (
        !Array.isArray(ids) ||
        ids.some(
          (id) =>
            typeof id !== 'string' ||
            !isUUID(id) ||
            !q.options.some((o) => o.id === id),
        ) ||
        new Set(ids).size !== ids.length
      )
        throw new BadRequestException(
          'Invalid, duplicate or out-of-scope option IDs.',
        );
      result.set(
        questionId,
        q.type === 'SINGLE_SELECT' ? (ids[0] as string) : (ids as string[]),
      );
    }
  }
  return result;
}
export function scoreAssessment(model: ExecutionModel, answers: ValidAnswers) {
  let total = new Prisma.Decimal(0);
  const questions = model.calculatorVersion.questions;
  if (model.questionScoringRules.length !== questions.length)
    config('Missing question scoring rules.');
  if (
    !model.questionScoringRules
      .reduce((sum, r) => sum.plus(r.weight), new Prisma.Decimal(0))
      .eq(100)
  )
    config('Question weights must sum to 100.');
  if (
    model.decisionScoringRules.length !==
    model.calculatorVersion.decisionOptions.length
  )
    config('Incomplete decision rules.');
  for (const q of questions) {
    const r = model.questionScoringRules.find((r) => r.questionId === q.id);
    if (!r) config(`Missing rule: ${q.id}`);
    const allowed: Record<string, string[]> = {
      YES_NO: ['YES_NO'],
      SINGLE_SELECT: ['SINGLE_OPTION'],
      MULTI_SELECT: ['SUM_SELECTED', 'ANY_SELECTED'],
      NUMBER: [],
    };
    if (!allowed[q.type].includes(r.scoringMethod))
      config(`Unsupported scoring method/type: ${q.id} (${q.type})`);
    const value = answers.get(q.id);
    if (r.scoringMethod === 'YES_NO' || r.scoringMethod === 'ANY_SELECTED') {
      if (r.optionScoringRules.length)
        config(`Unexpected option rules: ${q.id}`);
      if (value === true || (Array.isArray(value) && value.length > 0))
        total = total.plus(r.weight);
      continue;
    }
    const options = r.optionScoringRules;
    if (
      options.length !== q.options.length ||
      q.options.some(
        (o) => !options.some((r) => r.questionOptionId === o.id),
      ) ||
      options.some((o) => !o.weight.isFinite() || o.weight.lt(0))
    )
      config(`Incomplete or invalid option rules: ${q.id}`);
    const denominator =
      r.scoringMethod === 'SINGLE_OPTION'
        ? options.reduce(
            (max, o) => Prisma.Decimal.max(max, o.weight),
            new Prisma.Decimal(0),
          )
        : options.reduce((sum, o) => sum.plus(o.weight), new Prisma.Decimal(0));
    if (!denominator.gt(0))
      config(`Invalid normalization denominator: ${q.id}`);
    const selected = Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? [value]
        : [];
    const numerator = options
      .filter((o) => selected.includes(o.questionOptionId))
      .reduce((sum, o) => sum.plus(o.weight), new Prisma.Decimal(0));
    total = total.plus(numerator.div(denominator).mul(r.weight));
  }
  const score = total.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  if (!score.isFinite() || score.lt(0) || score.gt(100))
    config('Score outside database range.');
  let decision: { id: string; label: string } | undefined;
  for (const d of [...model.calculatorVersion.decisionOptions].sort(
    (a, b) => a.position - b.position,
  )) {
    const rule = model.decisionScoringRules.find(
      (r) => r.decisionOptionId === d.id,
    );
    if (!rule) config(`Missing decision rule: ${d.id}`);
    if (rule.minScore.lte(score)) decision = { id: d.id, label: d.label };
  }
  if (!decision) config('No decision covers the computed score.');
  return { score, decision };
}
