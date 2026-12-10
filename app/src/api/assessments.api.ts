import { z } from "zod";
import { apiClient } from "@/api/api-client";
import * as s from "@/schemas/assessment.schema";
const config = (token: string, signal?: AbortSignal) => {
  if (!token.trim()) throw new Error("An access token is required");
  return { headers: { Authorization: `Bearer ${token}` }, signal };
};
const optionalConfig = (token: string | undefined, signal?: AbortSignal) =>
  token === undefined ? { signal } : config(token, signal);
const cPath = (c: string) => `/calculators/${z.uuid().parse(c)}`;
const aPath = (a: string) => `/assessments/${z.uuid().parse(a)}`;

export async function getAssessmentForm(
  token: string | undefined,
  c: string,
  signal?: AbortSignal,
) {
  return s.assessmentFormSchema.parse(
    (
      await apiClient.get<unknown>(
        `${cPath(c)}/assessment-form`,
        optionalConfig(token, signal),
      )
    ).data,
  );
}
export async function previewAssessment(
  token: string | undefined,
  c: string,
  body: s.AssessmentRequest,
  signal?: AbortSignal,
) {
  return s.previewSchema.parse(
    (
      await apiClient.post<unknown>(
        `${cPath(c)}/assessments/preview`,
        s.assessmentRequestSchema.parse(body),
        optionalConfig(token, signal),
      )
    ).data,
  );
}
export async function submitAssessment(
  token: string | undefined,
  c: string,
  body: s.AssessmentRequest,
  signal?: AbortSignal,
) {
  return s.submittedAssessmentSchema.parse(
    (
      await apiClient.post<unknown>(
        `${cPath(c)}/assessments`,
        s.assessmentRequestSchema.parse(body),
        optionalConfig(token, signal),
      )
    ).data,
  );
}
export async function getAssessments(
  token: string,
  query: s.AssessmentListQuery = {},
  signal?: AbortSignal,
) {
  return s.historySchema.parse(
    (
      await apiClient.get<unknown>("/assessments", {
        ...config(token, signal),
        params: s.assessmentListQuerySchema.parse(query),
      })
    ).data,
  );
}
export async function getAssessment(
  token: string,
  a: string,
  signal?: AbortSignal,
) {
  return s.assessmentDetailSchema.parse(
    (await apiClient.get<unknown>(aPath(a), config(token, signal))).data,
  );
}
export async function putMyFeedback(
  token: string,
  a: string,
  body: s.FeedbackRequest,
  signal?: AbortSignal,
) {
  return s.feedbackSchema.parse(
    (
      await apiClient.put<unknown>(
        `${aPath(a)}/feedback/me`,
        s.feedbackRequestSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
export async function getAssessmentStats(
  token: string,
  query: s.AssessmentStatsQuery = {},
  signal?: AbortSignal,
) {
  return s.statsSchema.parse(
    (
      await apiClient.get<unknown>("/assessments/stats", {
        ...config(token, signal),
        params: s.assessmentStatsQuerySchema.parse(query),
      })
    ).data,
  );
}
