import {
  assessmentListQuerySchema,
  type AssessmentListQuery,
} from '@/schemas/assessment.schema';
const filterKeys = [
  'calculatorId',
  'calculatorVersionId',
  'modelVersionId',
  'decisionOptionId',
  'from',
  'to',
  'hasFeedback',
] as const;
const queryKeys = [
  ...filterKeys,
  'sortBy',
  'sortDirection',
  'page',
  'pageSize',
] as const;
// Search and unknown URL keys are intentionally not sent by this screen.
export function parseAssessmentHistoryQuery(params: URLSearchParams) {
  const values: Record<string, unknown> = {};
  for (const key of queryKeys) {
    const value = params.get(key);
    if (value !== null && value !== '')
      values[key] =
        key === 'page' || key === 'pageSize' ? Number(value) : value;
  }
  return assessmentListQuerySchema.safeParse(values);
}
export function assessmentHistorySearch(query: AssessmentListQuery) {
  const params = new URLSearchParams();
  for (const key of queryKeys) {
    const value = query[key];
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params;
}
export function assessmentFilterCount(query: AssessmentListQuery) {
  return filterKeys.filter((key) => !!query[key]).length;
}
export type HistoryScopeFilters = Pick<
  AssessmentListQuery,
  (typeof filterKeys)[number]
>;
export type AssessmentFilterOptions = {
  fixed?: HistoryScopeFilters;
  fields?: Partial<Record<keyof HistoryScopeFilters, boolean>>;
};
export function fixedAssessmentFilters(
  options: AssessmentFilterOptions,
): HistoryScopeFilters {
  return Object.fromEntries(
    filterKeys
      .filter((key) => options.fixed?.[key] !== undefined)
      .map((key) => [key, options.fixed![key]]),
  );
}
export function isAssessmentFilterVisible(
  key: keyof HistoryScopeFilters,
  options: AssessmentFilterOptions = {},
) {
  return options.fields?.[key] ?? options.fixed?.[key] === undefined;
}
export function editableAssessmentFilters(
  query: AssessmentListQuery,
  options: AssessmentFilterOptions = {},
): HistoryScopeFilters {
  return Object.fromEntries(
    filterKeys
      .filter(
        (key) =>
          isAssessmentFilterVisible(key, options) && query[key] !== undefined,
      )
      .map((key) => [key, query[key]]),
  );
}
