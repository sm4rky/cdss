import { z } from "zod";
import { apiClient } from "@/api/api-client";
import * as s from "@/schemas/training.schema";
const config = (token: string, signal?: AbortSignal) => {
  if (!token.trim()) throw new Error("An access token is required");
  return { headers: { Authorization: `Bearer ${token}` }, signal };
};
const runPath = (id: string) => `/training-runs/${z.uuid().parse(id)}`;
export async function previewTrainingRun(
  token: string,
  body: s.CreateTrainingRunRequest,
  signal?: AbortSignal,
) {
  const response = await apiClient.post<unknown>(
    "/training-runs/preview",
    s.createTrainingRunSchema.parse(body),
    config(token, signal),
  );
  return s.trainingPreviewSchema.parse(response.data);
}
export async function createTrainingRun(
  token: string,
  body: s.CreateTrainingRunRequest,
  signal?: AbortSignal,
) {
  const response = await apiClient.post<unknown>(
    "/training-runs",
    s.createTrainingRunSchema.parse(body),
    config(token, signal),
  );
  return s.createdTrainingRunSchema.parse(response.data);
}
export async function getTrainingRuns(
  token: string,
  query: s.TrainingListQuery = {},
  signal?: AbortSignal,
) {
  const response = await apiClient.get<unknown>("/training-runs", {
    ...config(token, signal),
    params: s.trainingListQuerySchema.parse(query),
  });
  return s.trainingRunsPageSchema.parse(response.data);
}
export async function getTrainingRun(
  token: string,
  id: string,
  signal?: AbortSignal,
) {
  const response = await apiClient.get<unknown>(
    runPath(id),
    config(token, signal),
  );
  return s.trainingRunDetailSchema.parse(response.data);
}
export async function cancelTrainingRun(
  token: string,
  id: string,
  signal?: AbortSignal,
) {
  const response = await apiClient.post<unknown>(
    `${runPath(id)}/cancel`,
    {},
    config(token, signal),
  );
  return s.trainingRunDetailSchema.parse(response.data);
}
export async function acceptTrainingRun(
  token: string,
  id: string,
  signal?: AbortSignal,
) {
  const response = await apiClient.post<unknown>(
    `${runPath(id)}/accept`,
    {},
    config(token, signal),
  );
  return s.acceptedTrainingModelSchema.parse(response.data);
}
