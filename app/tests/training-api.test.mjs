import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { AxiosError } from "axios";
import { apiClient } from "@/api/api-client.ts";
import * as api from "@/api/training.api.ts";
import * as s from "@/schemas/training.schema.ts";
import * as f from "./training-fixtures.mjs";
const original = apiClient.defaults.adapter;
afterEach(() => {
  apiClient.defaults.adapter = original;
});
const operations = [
  [
    "preview",
    () => api.previewTrainingRun("token", f.body),
    "post",
    "/training-runs/preview",
    f.body,
    f.preview,
    200,
  ],
  [
    "create",
    () => api.createTrainingRun("token", f.body),
    "post",
    "/training-runs",
    f.body,
    f.created,
    202,
  ],
  [
    "list",
    () => api.getTrainingRuns("token"),
    "get",
    "/training-runs",
    undefined,
    f.page,
    200,
  ],
  [
    "detail",
    () => api.getTrainingRun("token", f.id),
    "get",
    `/training-runs/${f.id}`,
    undefined,
    f.detail,
    200,
  ],
  [
    "cancel",
    () => api.cancelTrainingRun("token", f.id),
    "post",
    `/training-runs/${f.id}/cancel`,
    {},
    { ...f.detail, status: "CANCELLED", proposedFormula: null, report: null },
    200,
  ],
  [
    "accept",
    () => api.acceptTrainingRun("token", f.id),
    "post",
    `/training-runs/${f.id}/accept`,
    {},
    f.accepted,
    200,
  ],
];
for (const [name, invoke, method, path, body, data, status] of operations) {
  test(`${name} sends the authenticated wire contract and parses its backend payload`, async () => {
    let request;
    apiClient.defaults.adapter = async (config) => {
      request = config;
      return { config, data, status, statusText: "", headers: {} };
    };
    assert.deepEqual(await invoke(), data);
    assert.equal(request.baseURL, "/api/v1");
    assert.equal(request.url, path);
    assert.equal(request.method, method);
    assert.equal(request.headers.get("Authorization"), "Bearer token");
    assert.deepEqual(
      request.data === undefined ? undefined : JSON.parse(request.data),
      body,
    );
    if (name === "list")
      assert.deepEqual(request.params, {
        page: 1,
        pageSize: 10,
        sortBy: "createdAt",
        sortOrder: "desc",
      });
  });
  test(`${name} preserves HTTP errors`, async () => {
    const error = new AxiosError(
      "Denied",
      "ERR_BAD_REQUEST",
      undefined,
      undefined,
      { status: 403, data: { message: "Forbidden" } },
    );
    apiClient.defaults.adapter = async () => {
      throw error;
    };
    await assert.rejects(invoke(), (e) => e === error);
  });
}
test("forwards preview signal and every normalized list parameter", async () => {
  const controller = new AbortController();
  let request;
  apiClient.defaults.adapter = async (config) => {
    request = config;
    return {
      config,
      data: config.method === "post" ? f.preview : f.page,
      status: 200,
      headers: {},
    };
  };
  await api.previewTrainingRun("token", f.body, controller.signal);
  assert.equal(request.signal, controller.signal);
  const query = {
    page: 2,
    pageSize: 25,
    calculatorId: f.c,
    calculatorVersionId: f.v,
    baseModelVersionId: f.m,
    status: "RUNNING",
    from: "2026-12-01",
    to: "2026-12-14",
    sortBy: "status",
    sortOrder: "asc",
  };
  await api.getTrainingRuns("token", query);
  assert.deepEqual(request.params, query);
});
test("requests validate before transport and share the preview/create schema", async () => {
  let calls = 0;
  apiClient.defaults.adapter = async () => {
    calls++;
    throw new Error("Unexpected transport");
  };
  for (const config of [
    { ...f.body.config, consensusThreshold: 0.49 },
    { ...f.body.config, seed: 4294967296 },
    {
      ...f.body.config,
      splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 19 },
    },
    {
      ...f.body.config,
      ordinal: { ...f.body.config.ordinal, businessOrderConfirmed: false },
    },
    {
      ...f.body.config,
      ordinal: { ...f.body.config.ordinal, decisionOptionIds: [f.c, f.c] },
    },
  ])
    for (const invoke of [api.previewTrainingRun, api.createTrainingRun])
      await assert.rejects(invoke("token", { ...f.body, config }));
  await assert.rejects(api.getTrainingRun("token", "bad"));
  await assert.rejects(api.getTrainingRuns("token", { pageSize: 101 }));
  await assert.rejects(api.getTrainingRuns("token", { from: "2026-02-30" }));
  await assert.rejects(
    api.getTrainingRuns("token", { from: "2026-12-14", to: "2026-12-01" }),
  );
  await assert.rejects(api.previewTrainingRun("", f.body));
  assert.equal(calls, 0);
});
test("nullable detail fields are valid for every state; report and decimal formulas stay intact", () => {
  assert.deepEqual(
    s.trainingReportSchema.parse(f.result.report),
    f.result.report,
  );
  assert.deepEqual(
    s.trainingRunDetailSchema.parse(f.detail).proposedFormula,
    f.result.proposedFormula,
  );
  for (const status of s.trainingStatusSchema.options) {
    assert.equal(
      s.trainingRunDetailSchema.parse({
        ...f.detail,
        status,
        proposedFormula: null,
        report: null,
      }).status,
      status,
    );
  }
  assert.equal(
    s.acceptedTrainingModelSchema.parse({ ...f.accepted, status: "READY" })
      .status,
    "READY",
  );
  assert.equal(s.trainingPreviewSchema.parse(f.preview).canTrain, false);
  assert.equal(
    s.trainingRunDetailSchema.safeParse({
      ...f.detail,
      proposedFormula: {
        questionRules: [],
        decisionRules: [{ decisionOptionId: f.c, minScore: 0 }],
      },
    }).success,
    false,
  );
  assert.equal(
    s.trainingRunDetailSchema.safeParse({
      ...f.detail,
      report: { ...f.result.report, baseline: null },
    }).success,
    false,
  );
});
