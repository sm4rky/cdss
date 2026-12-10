import type {
  AssessmentDetail,
  AssessmentResult,
} from '@/schemas/assessment.schema';
export interface ResultSummary {
  id: string;
  calculatorName?: string;
  questionnaireVersion?: number;
  modelVersion?: number;
  score: string;
  decision: { id: string; label: string };
  createdAt: string;
  answeredQuestions?: number;
  totalQuestions?: number;
}
export function resultSummary(
  receipt: AssessmentResult | undefined,
  detail: AssessmentDetail | undefined,
): ResultSummary | undefined {
  if (receipt) {
    const version =
      detail?.id === receipt.id &&
      detail.modelVersion.id === receipt.modelVersionId &&
      detail.modelVersion.calculatorVersion.id === receipt.calculatorVersionId
        ? detail.modelVersion.calculatorVersion
        : undefined;
    return {
      ...(version && detail
        ? {
            calculatorName: version.calculator.name,
            questionnaireVersion: version.version,
            answeredQuestions: detail.answers.length,
            totalQuestions: version.questions.length,
          }
        : {}),
      ...receipt,
      ...receipt.context,
      modelVersion: version && detail ? detail.modelVersion.version : undefined,
    };
  }
  if (!detail) return;
  const version = detail.modelVersion.calculatorVersion;
  return {
    id: detail.id,
    calculatorName: version.calculator.name,
    questionnaireVersion: version.version,
    modelVersion: detail.modelVersion.version,
    score: detail.score,
    decision: detail.decisionOption,
    createdAt: detail.createdAt,
    answeredQuestions: detail.answers.length,
    totalQuestions: version.questions.length,
  };
}
