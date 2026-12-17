import {
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ScoringDto } from '@/calculators/management.dto';
import { scoreAssessment, type ExecutionModel } from '@/assessments/scoring';
import { QuestionType, TrainingSplit } from '@/generated/prisma/client';
import type { AnswerDto } from '@/assessments/assessment.dto';
import type { OrdinalOrderDto } from '@/training/training.dto';

export type WorkerPayload = {
  scoringVersion?: 2;
  questionnaireVersionId: string;
  baseModel: {
    modelVersionId: string;
    calculatorVersionId: string;
    questions: { id: string; type: QuestionType; options: { id: string }[] }[];
    decisionOptions: { id: string; position: number }[];
    formula: ScoringDto;
  };
  ordinal: OrdinalOrderDto;
  datasetSelection?: {
    sourceModelVersionIds: string[];
    from?: string;
    until?: string;
  };
  samples: {
    assessmentId: string;
    sourceModelVersionId?: string;
    assessmentCreatedAt?: string;
    answers: AnswerDto[];
    labelDecisionOptionId: string;
    split: TrainingSplit;
  }[];
};

// Relation names are intentionally converted to ScoringDto names, as Python expects.
export function basePayload(
  model: ExecutionModel,
  ordinal: OrdinalOrderDto,
): WorkerPayload {
  const q = model.calculatorVersion;
  try {
    scoreAssessment(model, new Map());
  } catch (error) {
    const response =
      error instanceof InternalServerErrorException
        ? error.getResponse()
        : undefined;
    const reason =
      response &&
      typeof response === 'object' &&
      'code' in response &&
      response.code === 'MODEL_CONFIGURATION_ERROR' &&
      'message' in response
        ? response.message
        : 'Scoring validation failed.';
    throw new BadRequestException({
      code: 'INVALID_BASE_MODEL_SCORING',
      message: 'Base model scoring configuration is invalid.',
      modelVersionId: model.id,
      reason,
    });
  }
  const formula: ScoringDto = {
    questionRules: q.questions.map((question) => {
      const r = model.questionScoringRules.find(
        (r) => r.questionId === question.id,
      )!;
      return {
        questionId: question.id,
        weight: r.weight.toFixed(2),
        scoringMethod: r.scoringMethod,
        optionRules: [...r.optionScoringRules]
          .sort((a, b) => a.questionOptionId.localeCompare(b.questionOptionId))
          .map((o) => ({
            questionOptionId: o.questionOptionId,
            weight: o.weight.toFixed(2),
          })),
      };
    }),
    decisionRules: q.decisionOptions.map((d) => ({
      decisionOptionId: d.id,
      minScore: model.decisionScoringRules
        .find((r) => r.decisionOptionId === d.id)!
        .minScore.toFixed(4),
    })),
  };
  const positions = q.decisionOptions.map((d) => d.position);
  const thresholds = formula.decisionRules.map((r) => Number(r.minScore));
  if (
    !q.questions.length ||
    q.decisionOptions.length < 2 ||
    positions.some((p) => !Number.isInteger(p) || p < 0) ||
    new Set(positions).size !== positions.length ||
    validateSync(plainToInstance(ScoringDto, formula)).length ||
    formula.questionRules.some((r) => Number(r.weight) > 100) ||
    thresholds[0] !== 0 ||
    thresholds.some((t, i) => t > 100 || (i > 0 && t < thresholds[i - 1]))
  )
    throw new BadRequestException(
      'Base model is not valid for ordinal training.',
    );
  const order = q.decisionOptions.map((d) => d.id);
  if (
    !ordinal.businessOrderConfirmed ||
    JSON.stringify(ordinal.decisionOptionIds) !== JSON.stringify(order)
  )
    throw new BadRequestException(
      'Explicit business ordinal order must match decision positions.',
    );
  return {
    scoringVersion: 2,
    questionnaireVersionId: q.id,
    baseModel: {
      modelVersionId: model.id,
      calculatorVersionId: q.id,
      questions: q.questions.map((question) => ({
        id: question.id,
        type: question.type,
        options: question.options.map((o) => ({ id: o.id })),
      })),
      decisionOptions: q.decisionOptions.map((d) => ({
        id: d.id,
        position: d.position,
      })),
      formula,
    },
    ordinal,
    samples: [],
  };
}
