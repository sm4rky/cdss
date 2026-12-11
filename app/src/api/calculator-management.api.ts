import { z } from 'zod';
import { apiClient } from '@/api/api-client';
import * as s from '@/schemas/calculator-management.schema';
const config = (token: string, signal?: AbortSignal) => {
  if (!token.trim()) throw new Error('An access token is required');
  return { headers: { Authorization: `Bearer ${token}` }, signal };
};
const cPath = (c: string) => `/calculators/${z.uuid().parse(c)}`;
const vPath = (c: string, v: string) =>
  `${cPath(c)}/versions/${z.uuid().parse(v)}`;
const mPath = (c: string, v: string, m: string) =>
  `${vPath(c, v)}/models/${z.uuid().parse(m)}`;

export async function getManagedCalculators(
  token: string,
  query: s.CalculatorListQuery = {},
  signal?: AbortSignal,
) {
  const response = await apiClient.get<unknown>('/calculators', {
    ...config(token, signal),
    params: s.calculatorListQuerySchema.parse(query),
  });
  return s.managedCalculatorsPageSchema.parse(response.data);
}
export async function createCalculator(
  token: string,
  body: s.CalculatorNameRequest,
  signal?: AbortSignal,
) {
  return s.calculatorDetailSchema.parse(
    (
      await apiClient.post<unknown>(
        '/calculators',
        s.calculatorNameSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
export async function getCalculator(
  token: string,
  c: string,
  signal?: AbortSignal,
) {
  return s.calculatorDetailsSchema.parse(
    (await apiClient.get<unknown>(cPath(c), config(token, signal))).data,
  );
}
export async function renameCalculator(
  token: string,
  c: string,
  body: s.CalculatorNameRequest,
  signal?: AbortSignal,
) {
  return s.calculatorDetailSchema.parse(
    (
      await apiClient.patch<unknown>(
        cPath(c),
        s.calculatorNameSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
export async function createQuestionnaire(
  token: string,
  c: string,
  body: s.CreateQuestionnaireRequest = {},
  signal?: AbortSignal,
) {
  return s.questionnaireSchema.parse(
    (
      await apiClient.post<unknown>(
        `${cPath(c)}/versions`,
        s.createQuestionnaireSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
export async function getQuestionnaire(
  token: string,
  c: string,
  v: string,
  signal?: AbortSignal,
) {
  return s.questionnaireDetailsSchema.parse(
    (await apiClient.get<unknown>(vPath(c, v), config(token, signal))).data,
  );
}
export async function saveQuestionnaire(
  token: string,
  c: string,
  v: string,
  body: s.QuestionnaireRequest,
  signal?: AbortSignal,
) {
  return s.questionnaireSchema.parse(
    (
      await apiClient.put<unknown>(
        `${vPath(c, v)}/questionnaire`,
        s.questionnaireRequestSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
export async function confirmQuestionnaire(
  token: string,
  c: string,
  v: string,
  signal?: AbortSignal,
) {
  return s.questionnaireSchema.parse(
    (
      await apiClient.post<unknown>(
        `${vPath(c, v)}/confirm`,
        {},
        config(token, signal),
      )
    ).data,
  );
}
export async function createModel(
  token: string,
  c: string,
  v: string,
  body: s.CreateModelRequest = {},
  signal?: AbortSignal,
) {
  return s.modelSchema.parse(
    (
      await apiClient.post<unknown>(
        `${vPath(c, v)}/models`,
        s.createModelSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
export async function getModel(
  token: string,
  c: string,
  v: string,
  m: string,
  signal?: AbortSignal,
) {
  return s.modelDetailsSchema.parse(
    (await apiClient.get<unknown>(mPath(c, v, m), config(token, signal))).data,
  );
}
export async function saveModelScoring(
  token: string,
  c: string,
  v: string,
  m: string,
  body: s.ScoringRequest,
  signal?: AbortSignal,
) {
  return s.modelSchema.parse(
    (
      await apiClient.put<unknown>(
        `${mPath(c, v, m)}/scoring`,
        s.scoringRequestSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
export async function confirmModel(
  token: string,
  c: string,
  v: string,
  m: string,
  signal?: AbortSignal,
) {
  return s.modelSchema.parse(
    (
      await apiClient.post<unknown>(
        `${mPath(c, v, m)}/confirm`,
        {},
        config(token, signal),
      )
    ).data,
  );
}
export async function setCalculatorPublication(
  token: string,
  c: string,
  body: s.PublicationRequest,
  signal?: AbortSignal,
) {
  return s.calculatorDetailSchema.parse(
    (
      await apiClient.put<unknown>(
        `${cPath(c)}/publication`,
        s.publicationRequestSchema.parse(body),
        config(token, signal),
      )
    ).data,
  );
}
