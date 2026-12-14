import {
  trainingListQuerySchema,
  type TrainingListQuery,
} from "@/schemas/training.schema";
const keys = [
  "page",
  "pageSize",
  "calculatorId",
  "calculatorVersionId",
  "baseModelVersionId",
  "status",
  "from",
  "to",
  "sortBy",
  "sortOrder",
] as const;
export function parseTrainingListQuery(params: URLSearchParams) {
  const values: Record<string, unknown> = {};
  for (const key of keys) {
    const value = params.get(key);
    if (value !== null && value !== "")
      values[key] =
        key === "page" || key === "pageSize" ? Number(value) : value;
  }
  return trainingListQuerySchema.safeParse(values);
}
export function trainingListSearch(query: TrainingListQuery) {
  const params = new URLSearchParams();
  for (const key of keys) {
    const value = query[key];
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params;
}

export function trainingFilterCount(query: TrainingListQuery) {
  return [
    query.calculatorId,
    query.calculatorVersionId,
    query.baseModelVersionId,
    query.status,
    query.from,
    query.to,
  ].filter(Boolean).length;
}
