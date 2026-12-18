export const ASSESSMENT_FORM_CACHE_TTL_MS = 300_000;

export function assessmentFormKey(
  calculatorId: string,
  calculatorVersionId: string,
  modelVersionId: string,
): string {
  return `assessments:form:v1:${calculatorId}:${calculatorVersionId}:${modelVersionId}`;
}
