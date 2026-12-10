import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { AxiosError } from "axios";
import { apiClient } from "@/api/api-client.ts";
import * as api from "@/api/assessments.api.ts";
import {
  assessmentListQuerySchema,
  assessmentStatsQuerySchema,
} from "@/schemas/assessment.schema.ts";
const c = "66122e75-2bc8-4377-a782-df7600a11013",
  v = "55ec73ee-fd80-46c0-bb8a-6668cadf73b6",
  m = "ad665063-3fe5-4227-b883-f7072a6df8d0",
  q = "44e368e0-f538-45b7-83ba-b954acc58c44",
  d = "45316c50-85c2-4b72-9879-23e2efd707ec";
const timestamp = "2026-12-10T12:00:00.000Z";
const form = {
  calculatorId: c,
  calculatorName: "Example",
  calculatorVersionId: v,
  modelVersionId: m,
  questions: [
    { id: q, prompt: "Present?", type: "YES_NO", position: 1, options: [] },
  ],
};
const result = {
  calculatorId: c,
  calculatorVersionId: v,
  modelVersionId: m,
  score: "25.1234",
  decision: { id: d, label: "Decision" },
};
const feedback = {
  id: d,
  assessmentId: c,
  reviewerId: v,
  decisionOptionId: d,
  createdAt: timestamp,
  updatedAt: timestamp,
};
const item = {
  id: c,
  createdAt: timestamp,
  score: "25.1234",
  decisionOption: result.decision,
  modelVersion: {
    id: m,
    version: 1,
    calculatorVersion: {
      id: v,
      version: 1,
      calculator: { id: c, name: "Example" },
    },
  },
  user: null,
  hasFeedback: false,
  feedbackCount: 0,
};
const { feedbackCount: _historyCount, ...detailItem } = item;
const detail = {
  ...detailItem,
  modelVersionId: m,
  answers: [{ questionId: q, value: false }],
  modelVersion: {
    ...item.modelVersion,
    calculatorVersion: {
      ...item.modelVersion.calculatorVersion,
      questions: form.questions,
      decisionOptions: [{ id: d, label: "Decision", position: 1 }],
    },
  },
  feedbackSummary: [],
  myFeedback: null,
};
const original = apiClient.defaults.adapter;
const response = (config, data) => ({
  config,
  data,
  status: 200,
  statusText: "",
  headers: {},
});
afterEach(() => {
  apiClient.defaults.adapter = original;
});
const cases = [
  [
    "form",
    () => api.getAssessmentForm(undefined, c),
    "get",
    `/calculators/${c}/assessment-form`,
    undefined,
    form,
    false,
  ],
  [
    "authenticated form",
    () => api.getAssessmentForm("token", c),
    "get",
    `/calculators/${c}/assessment-form`,
    undefined,
    form,
    true,
  ],
  [
    "preview",
    () =>
      api.previewAssessment(undefined, c, {
        modelVersionId: m,
        answers: [{ questionId: q, value: false }],
      }),
    "post",
    `/calculators/${c}/assessments/preview`,
    { modelVersionId: m, answers: [{ questionId: q, value: false }] },
    result,
    false,
  ],
  [
    "submit",
    () => api.submitAssessment("token", c, { modelVersionId: m, answers: [] }),
    "post",
    `/calculators/${c}/assessments`,
    { modelVersionId: m, answers: [] },
    { ...result, id: c, createdAt: timestamp },
    true,
  ],
  [
    "history",
    () => api.getAssessments("token"),
    "get",
    "/assessments",
    undefined,
    { items: [item], total: 1, page: 1, pageSize: 10, totalPages: 1 },
    true,
  ],
  [
    "detail",
    () => api.getAssessment("token", c),
    "get",
    `/assessments/${c}`,
    undefined,
    detail,
    true,
  ],
  [
    "feedback",
    () => api.putMyFeedback("token", c, { decisionOptionId: d }),
    "put",
    `/assessments/${c}/feedback/me`,
    { decisionOptionId: d },
    feedback,
    true,
  ],
  [
    "stats",
    () => api.getAssessmentStats("token"),
    "get",
    "/assessments/stats",
    undefined,
    {
      totalSubmitted: 0,
      totalWithFeedback: 0,
      days: [{ date: "2026-12-01", submitted: 0, withFeedback: 0 }],
    },
    true,
  ],
];
for (const [name, call, method, url, body, data, authenticated] of cases)
  test(`assessment API ${name}: endpoint, token, body and schema`, async () => {
    apiClient.defaults.adapter = async (config) => {
      assert.equal(config.url, url);
      assert.equal(config.method, method);
      assert.equal(
        config.headers.get("Authorization"),
        authenticated ? "Bearer token" : undefined,
      );
      if (body) assert.deepEqual(JSON.parse(config.data), body);
      return response(config, data);
    };
    assert.deepEqual(await call(), data);
  });
test("history validates and normalizes filters including false, dates, defaults", async () => {
  const query = {
    calculatorId: c,
    hasFeedback: "false",
    search: "  Example  ",
    from: "2026-12-01",
    to: "2026-12-10",
    page: 2,
  };
  const signal = new AbortController().signal;
  apiClient.defaults.adapter = async (config) => {
    assert.deepEqual(config.params, {
      ...query,
      search: "Example",
      pageSize: 10,
      sortBy: "createdAt",
      sortDirection: "desc",
    });
    assert.equal(config.signal, signal);
    return response(config, {
      items: [],
      total: 0,
      page: 2,
      pageSize: 10,
      totalPages: 0,
    });
  };
  await api.getAssessments("token", query, signal);
  for (const query of [
    { page: 0 },
    { pageSize: 101 },
    { hasFeedback: false },
    { from: "2026-02-30" },
    { from: "2026-02-02", to: "2026-02-01" },
    { sortBy: "id" },
    { calculatorId: "bad" },
  ])
    assert.equal(assessmentListQuerySchema.safeParse(query).success, false);
  assert.equal(
    assessmentStatsQuerySchema.safeParse({ from: "2024-02-29" }).success,
    true,
  );
});
test("invalid inputs fail before transport for identity and client-calculated result", async () => {
  let calls = 0;
  apiClient.defaults.adapter = async () => {
    calls++;
    throw new Error("Transport must not run");
  };
  for (const call of [
    () => api.getAssessments(""),
    () => api.getAssessment("token", "bad"),
    () => api.putMyFeedback("token", c, { decisionOptionId: "bad" }),
    () =>
      api.previewAssessment(undefined, c, {
        modelVersionId: m,
        answers: [],
        score: 100,
      }),
    () => api.getAssessmentForm("", c),
    () => api.getAssessmentStats("token", { calculatorId: "bad" }),
  ])
    await assert.rejects(call());
  assert.equal(calls, 0);
});
test("Axios errors including publication/initialization changes pass through without retries", async () => {
  for (const code of ["MODEL_VERSION_CHANGED", "USER_NOT_INITIALIZED"]) {
    let calls = 0;
    const error = new AxiosError(
      "Failed",
      "ERR_BAD_RESPONSE",
      undefined,
      {},
      { status: 409, data: { code } },
    );
    apiClient.defaults.adapter = async () => {
      calls++;
      throw error;
    };
    await assert.rejects(
      api.submitAssessment("token", c, { modelVersionId: m, answers: [] }),
      (e) => e === error,
    );
    assert.equal(calls, 1);
  }
});
test("response schemas reject numeric scores and incomplete history", async () => {
  apiClient.defaults.adapter = async (config) =>
    response(config, { ...result, score: 25 });
  await assert.rejects(
    api.previewAssessment(undefined, c, { modelVersionId: m, answers: [] }),
    { name: "ZodError" },
  );
  apiClient.defaults.adapter = async (config) =>
    response(config, {
      items: [{}],
      total: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
  await assert.rejects(api.getAssessments("token"), { name: "ZodError" });
});
test("aborted reads do not reach transport", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  apiClient.defaults.adapter = async () => {
    calls++;
    throw new Error("Transport must not run");
  };
  await assert.rejects(api.getAssessmentForm(undefined, c, controller.signal));
  assert.equal(calls, 0);
});
