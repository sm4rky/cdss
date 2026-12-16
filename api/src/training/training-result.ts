import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Prisma } from '@/generated/prisma/client';
import { ScoringDto } from '@/calculators/management.dto';
import {
  scoreAssessment,
  validateAnswers,
  type ExecutionModel,
} from '@/assessments/scoring';
import type { WorkerPayload } from '@/training/worker-payload';

type JsonObject = Record<string, any>;
type Success = {
  attempt: number;
  status: 'SUCCEEDED';
  proposedFormula: ScoringDto;
  report: JsonObject;
};
type Failure = { attempt: number; status: 'FAILED'; errorCode: string };
const penalties = [0.01, 0.1, 1];

function check(condition: unknown): asserts condition {
  if (!condition)
    throw new BadRequestException({
      code: 'INVALID_TRAINING_RESULT',
      message: 'Invalid training result.',
    });
}
function object(value: unknown): asserts value is JsonObject {
  check(value !== null && typeof value === 'object' && !Array.isArray(value));
}
function keys(value: JsonObject, allowed: string[]) {
  check(Object.keys(value).every((k) => allowed.includes(k)));
}
function equal(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const x = a as JsonObject,
      y = b as JsonObject;
    return (
      Object.keys(x).length === Object.keys(y).length &&
      Object.keys(x).every((k) => equal(x[k], y[k]))
    );
  }
  return a === b;
}
function text(value: unknown, max = 500): asserts value is string {
  check(typeof value === 'string' && value.length <= max);
}
function finite(value: unknown): asserts value is number {
  check(typeof value === 'number' && Number.isFinite(value));
}

function execution(
  payload: WorkerPayload,
  formula: ScoringDto,
): ExecutionModel {
  return {
    calculatorVersion: {
      questions: payload.baseModel.questions,
      decisionOptions: payload.baseModel.decisionOptions,
    },
    questionScoringRules: formula.questionRules.map((r) => ({
      ...r,
      weight: new Prisma.Decimal(r.weight),
      optionScoringRules: r.optionRules.map((o) => ({
        ...o,
        weight: new Prisma.Decimal(o.weight),
      })),
    })),
    decisionScoringRules: formula.decisionRules.map((r) => ({
      ...r,
      minScore: new Prisma.Decimal(r.minScore),
    })),
  } as unknown as ExecutionModel;
}

export function formulaCheck(
  payload: WorkerPayload,
  value: unknown,
): ScoringDto {
  if (
    payload.scoringVersion !== 2 &&
    payload.baseModel.formula.questionRules.some((r) => r.optionRules.length)
  )
    throw new BadRequestException(
      'This run uses legacy option scoring. Create a new training run.',
    );
  object(value);
  keys(value, ['questionRules', 'decisionRules']);
  const formula = plainToInstance(ScoringDto, value);
  check(
    validateSync(formula, { whitelist: true, forbidNonWhitelisted: true })
      .length === 0,
  );
  const base = payload.baseModel.formula;
  check(
    equal(
      formula.questionRules.map((r) => [
        r.questionId,
        r.scoringMethod,
        r.optionRules.map((o) => o.questionOptionId),
      ]),
      base.questionRules.map((r) => [
        r.questionId,
        r.scoringMethod,
        r.optionRules.map((o) => o.questionOptionId),
      ]),
    ),
  );
  check(
    equal(
      formula.decisionRules.map((r) => r.decisionOptionId),
      base.decisionRules.map((r) => r.decisionOptionId),
    ),
  );
  const thresholds = formula.decisionRules.map(
    (r) => new Prisma.Decimal(r.minScore),
  );
  check(
    thresholds[0].eq(0) &&
      thresholds.every(
        (t, i) => t.lte(100) && (i === 0 || t.gte(thresholds[i - 1])),
      ),
  );
  check(
    formula.questionRules.every((r) => new Prisma.Decimal(r.weight).lte(100)),
  );
  scoreAssessment(execution(payload, formula), new Map());
  return formula;
}

function metrics(payload: WorkerPayload, formula: ScoringDto, split: string) {
  const order = payload.ordinal.decisionOptionIds;
  const matrix: number[][] = order.map(() => order.map(() => 0));
  const model = execution(payload, formula);
  const samples = payload.samples.filter((s) => s.split === split);
  for (const s of samples) {
    const predicted = scoreAssessment(model, validateAnswers(model, s.answers))
      .decision.id;
    matrix[order.indexOf(s.labelDecisionOptionId)][order.indexOf(predicted)]++;
  }
  return {
    accuracy: matrix.reduce((n, r, i) => n + r[i], 0) / samples.length,
    meanAbsoluteOrdinalError:
      matrix.reduce(
        (n, r, i) => n + r.reduce((m, v, j) => m + v * Math.abs(i - j), 0),
        0,
      ) / samples.length,
    confusionMatrix: matrix,
  };
}

function ties(formula: ScoringDto) {
  return formula.questionRules
    .filter((r) => r.scoringMethod === 'SINGLE_OPTION')
    .flatMap((r) => {
      const max = Prisma.Decimal.max(
        ...r.optionRules.map((o) => new Prisma.Decimal(o.weight)),
      );
      const ids = r.optionRules
        .filter((o) => max.eq(o.weight))
        .map((o) => o.questionOptionId);
      return ids.length > 1
        ? [{ questionId: r.questionId, maxOptionIds: ids }]
        : [];
    });
}

function movement(base: ScoringDto, formula: ScoringDto) {
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const options = (f: ScoringDto) =>
    f.questionRules.flatMap((r) =>
      r.optionRules.map((o) => Number(o.weight) / 100),
    );
  const squared = (a: number[], b: number[]) =>
    mean(a.map((v, i) => (v - b[i]) ** 2));
  const groups = [
    squared(
      base.questionRules.map((r) => Number(r.weight) / 100),
      formula.questionRules.map((r) => Number(r.weight) / 100),
    ),
  ];
  if (options(base).length)
    groups.push(squared(options(base), options(formula)));
  groups.push(
    squared(
      base.decisionRules.slice(1).map((r) => Number(r.minScore) / 100),
      formula.decisionRules.slice(1).map((r) => Number(r.minScore) / 100),
    ),
  );
  return mean(groups);
}

function reportCheck(
  payload: WorkerPayload,
  formula: ScoringDto,
  report: unknown,
) {
  object(report);
  keys(report, [
    'baseModelVersionId',
    'questionnaireVersionId',
    'selection',
    'reason',
    'selectedPenalty',
    'referenceLabels',
    'ordinalDecisionOptionIds',
    'confusionMatrixAxes',
    'sampleCounts',
    'baseline',
    'selected',
    'parameterChanges',
    'normalizedMovement',
    'singleOptionMaxTies',
    'solver',
  ]);
  const order = payload.ordinal.decisionOptionIds,
    base = payload.baseModel.formula;
  check(report.baseModelVersionId === payload.baseModel.modelVersionId);
  check(report.questionnaireVersionId === payload.questionnaireVersionId);
  check(equal(report.ordinalDecisionOptionIds, order));
  check(
    equal(report.confusionMatrixAxes, {
      rows: 'reference',
      columns: 'prediction',
      order,
    }),
  );
  check(
    report.referenceLabels ===
      'Clinician feedback reference labels; not clinical ground truth',
  );
  text(report.reason);
  for (const field of ['sampleCounts', 'baseline', 'selected']) {
    object(report[field]);
    keys(report[field], ['TRAIN', 'VALIDATION', 'TEST']);
  }
  object(report.sampleCounts);
  object(report.baseline);
  object(report.selected);
  for (const split of ['TRAIN', 'VALIDATION', 'TEST']) {
    const rows = payload.samples.filter((s) => s.split === split);
    check(
      equal(report.sampleCounts[split], {
        total: rows.length,
        byDecision: Object.fromEntries(
          order.map((id) => [
            id,
            rows.filter((s) => s.labelDecisionOptionId === id).length,
          ]),
        ),
      }),
    );
    for (const [field, f] of [
      ['baseline', base],
      ['selected', formula],
    ] as const) {
      const actual = metrics(payload, f, split);
      const group: unknown = report[field];
      object(group);
      const value: unknown = group[split];
      object(value);
      keys(value, Object.keys(actual));
      finite(value.accuracy);
      finite(value.meanAbsoluteOrdinalError);
      check(Math.abs(value.accuracy - actual.accuracy) < 1e-10);
      check(
        Math.abs(
          value.meanAbsoluteOrdinalError - actual.meanAbsoluteOrdinalError,
        ) < 1e-10,
      );
      check(equal(value.confusionMatrix, actual.confusionMatrix));
    }
  }
  if (report.selection === 'BASELINE_RETAINED') {
    check(equal(formula, base) && report.selectedPenalty === null);
  } else {
    finite(report.selectedPenalty);
    object(report.selected.VALIDATION);
    object(report.baseline.VALIDATION);
    check(
      report.selection === 'CANDIDATE_SELECTED' &&
        penalties.includes(report.selectedPenalty),
    );
    check(
      report.selected.VALIDATION.meanAbsoluteOrdinalError <
        report.baseline.VALIDATION.meanAbsoluteOrdinalError,
    );
  }
  finite(report.normalizedMovement);
  check(Math.abs(report.normalizedMovement - movement(base, formula)) < 1e-8);
  check(
    equal(report.singleOptionMaxTies, {
      baseline: ties(base),
      selected: ties(formula),
    }),
  );
  const changes: JsonObject[] = [];
  for (const [i, a] of base.questionRules.entries()) {
    const b = formula.questionRules[i];
    if (a.weight !== b.weight)
      changes.push({
        questionId: a.questionId,
        parameter: 'weight',
        before: a.weight,
        after: b.weight,
      });
    for (const [j, o] of a.optionRules.entries()) {
      const p = b.optionRules[j];
      if (o.weight !== p.weight)
        changes.push({
          questionId: a.questionId,
          questionOptionId: o.questionOptionId,
          parameter: 'weight',
          before: o.weight,
          after: p.weight,
        });
    }
  }
  for (const [i, a] of base.decisionRules.entries()) {
    const b = formula.decisionRules[i];
    if (a.minScore !== b.minScore)
      changes.push({
        decisionOptionId: a.decisionOptionId,
        parameter: 'minScore',
        before: a.minScore,
        after: b.minScore,
      });
  }
  check(equal(report.parameterChanges, changes));
  const solver: unknown = report.solver;
  object(solver);
  keys(solver, [
    'method',
    'maxIterations',
    'temperatureScorePoints',
    'candidates',
    'globalOptimalityClaimed',
  ]);
  check(
    solver.method === 'SLSQP' &&
      solver.maxIterations === 200 &&
      solver.temperatureScorePoints === 5 &&
      solver.globalOptimalityClaimed === false,
  );
  check(Array.isArray(solver.candidates) && solver.candidates.length === 3);
  for (const [i, c] of solver.candidates.entries()) {
    object(c);
    keys(c, [
      'penalty',
      'success',
      'status',
      'message',
      'iterations',
      'fitLoss',
      'valid',
      'rejectionReason',
      'validation',
      'movement',
      'singleOptionMaxTies',
    ]);
    check(c.penalty === penalties[i] && typeof c.valid === 'boolean');
    if ('message' in c) text(c.message);
    if ('rejectionReason' in c) text(c.rejectionReason);
    if ('success' in c) check(typeof c.success === 'boolean');
    if ('status' in c) check(Number.isInteger(c.status));
    if ('iterations' in c)
      check(
        Number.isInteger(c.iterations) &&
          c.iterations >= 0 &&
          c.iterations <= 200,
      );
    if ('fitLoss' in c && c.fitLoss !== null) finite(c.fitLoss);
    if (c.valid) {
      check(c.success === true);
      finite(c.movement);
      check(c.movement >= 0);
      object(c.validation);
      keys(c.validation, [
        'accuracy',
        'meanAbsoluteOrdinalError',
        'confusionMatrix',
      ]);
      finite(c.validation.accuracy);
      finite(c.validation.meanAbsoluteOrdinalError);
      check(c.validation.accuracy >= 0 && c.validation.accuracy <= 1);
      check(
        c.validation.meanAbsoluteOrdinalError >= 0 &&
          c.validation.meanAbsoluteOrdinalError <= order.length - 1,
      );
      check(
        Array.isArray(c.validation.confusionMatrix) &&
          c.validation.confusionMatrix.length === order.length,
      );
      for (const row of c.validation.confusionMatrix)
        check(
          Array.isArray(row) &&
            row.length === order.length &&
            row.every((n: unknown) => Number.isInteger(n) && Number(n) >= 0),
        );
      check(Array.isArray(c.singleOptionMaxTies));
      for (const t of c.singleOptionMaxTies) {
        object(t);
        keys(t, ['questionId', 'maxOptionIds']);
        const q = base.questionRules.find(
          (r) =>
            r.questionId === t.questionId &&
            r.scoringMethod === 'SINGLE_OPTION',
        );
        check(
          q &&
            Array.isArray(t.maxOptionIds) &&
            t.maxOptionIds.length > 1 &&
            new Set(t.maxOptionIds).size === t.maxOptionIds.length &&
            t.maxOptionIds.every((id: unknown) =>
              q.optionRules.some((o) => o.questionOptionId === id),
            ),
        );
      }
    }
  }
  if (report.selection === 'CANDIDATE_SELECTED')
    check(
      solver.candidates.some(
        (c: JsonObject) => c.penalty === report.selectedPenalty && c.valid,
      ),
    );
}

export function validateResult(
  value: unknown,
  payload: WorkerPayload,
): Success | Failure {
  try {
    object(value);
    check(
      Number.isInteger(value.attempt) &&
        value.attempt >= 1 &&
        value.attempt <= 2147483647,
    );
    if (value.status === 'FAILED') {
      keys(value, ['attempt', 'status', 'errorCode']);
      text(value.errorCode);
      check(
        ['TRAINING_INPUT_ERROR', 'TRAINING_ERROR', 'RESULT_INVALID'].includes(
          value.errorCode,
        ),
      );
      return value as Failure;
    }
    keys(value, ['attempt', 'status', 'proposedFormula', 'report']);
    check(value.status === 'SUCCEEDED' && payload?.baseModel);
    const formula = formulaCheck(payload, value.proposedFormula);
    reportCheck(payload, formula, value.report);
    return value as Success;
  } catch {
    throw new BadRequestException({
      code: 'INVALID_TRAINING_RESULT',
      message: 'Invalid training result.',
    });
  }
}
