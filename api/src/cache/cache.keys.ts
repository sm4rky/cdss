import { createHash } from 'node:crypto';
import type { StatsQueryDto } from '@/assessments/assessment.dto';

export const ASSESSMENT_FORM_CACHE_TTL_MS = 300_000;

export function assessmentFormKey(
  calculatorId: string,
  calculatorVersionId: string,
  modelVersionId: string,
): string {
  return `assessments:form:v1:${calculatorId}:${calculatorVersionId}:${modelVersionId}`;
}

export const ASSESSMENT_STATS_CACHE_TTL_MS = 60_000;

// All authorized clinicians currently share the same statistics dataset.
export function assessmentStatsKey(query: StatsQueryDto): string {
  const filters = {
    calculatorId: query.calculatorId?.toLowerCase() ?? null,
    calculatorVersionId: query.calculatorVersionId?.toLowerCase() ?? null,
    modelVersionId: query.modelVersionId?.toLowerCase() ?? null,
    from: query.from ?? null,
    to: query.to ?? null,
  };
  const hash = createHash('sha256')
    .update(JSON.stringify(filters))
    .digest('hex');
  return `assessments:stats:v1:${hash}`;
}

export const QUESTIONNAIRE_VERSION_DETAILS_CACHE_TTL_MS = 1_800_000;
export const MODEL_VERSION_DETAILS_CACHE_TTL_MS = 1_800_000;
export const TRAINING_RUN_RESULT_CACHE_TTL_MS = 1_800_000;
export function questionnaireVersionDetailsKey(c: string, v: string): string {
  return `calculators:questionnaire-version:details:v1:${c}:${v}`;
}
export function modelVersionDetailsKey(
  c: string,
  v: string,
  m: string,
): string {
  return `calculators:model-version:details:v1:${c}:${v}:${m}`;
}
export function trainingRunResultKey(id: string): string {
  return `training:run:result:v1:${id}`;
}
