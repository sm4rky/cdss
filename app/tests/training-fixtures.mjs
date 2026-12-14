import { readFileSync } from "node:fs";
export const result = JSON.parse(
  readFileSync(
    new URL("../../worker/tests/fixtures/example-result.json", import.meta.url),
    "utf8",
  ),
);
export const id = "9f391a78-19b4-4e54-8951-2d1dbd56dcaa";
export const c = "66122e75-2bc8-4377-a782-df7600a11013";
export const v = result.report.questionnaireVersionId;
export const m = result.report.baseModelVersionId;
export const timestamp = "2026-12-14T12:00:00.000Z";
export const body = {
  calculatorVersionId: v,
  baseModelVersionId: m,
  config: {
    consensusThreshold: 0.75,
    seed: 42,
    splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 20 },
    ordinal: {
      businessOrderConfirmed: true,
      decisionOptionIds: result.report.ordinalDecisionOptionIds,
    },
  },
};
export const preview = {
  consideredAssessmentCount: 0,
  eligibleSampleCount: 0,
  excludedCounts: { tiedVotes: 0, belowConsensusThreshold: 0 },
  labelCounts: result.report.ordinalDecisionOptionIds.map(
    (decisionOptionId) => ({ decisionOptionId, count: 0 }),
  ),
  splitCounts: { TRAIN: 0, VALIDATION: 0, TEST: 0 },
  canTrain: false,
  reasons: [{ code: "EMPTY_SPLITS", splits: ["TRAIN", "VALIDATION", "TEST"] }],
};
export const created = { id, status: "QUEUED", datasetFrozenAt: timestamp };
const common = {
  id,
  baseModelVersionId: m,
  requestedById: c,
  status: "SUCCEEDED",
  stage: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  startedAt: timestamp,
  finishedAt: timestamp,
  cancelRequestedAt: null,
  errorCode: null,
};
export const summary = {
  ...common,
  baseModelVersion: {
    id: m,
    version: 1,
    calculatorVersionId: v,
    calculatorVersion: { id: v, version: 1, calculatorId: c },
  },
  resultModel: null,
};
export const page = {
  items: [summary],
  total: 1,
  page: 1,
  pageSize: 10,
  totalPages: 1,
};
export const detail = {
  ...common,
  config: body.config,
  datasetFrozenAt: timestamp,
  ...result,
  resultModel: null,
  baseModelVersion: {
    ...summary.baseModelVersion,
    status: "READY",
    calculatorVersion: {
      ...summary.baseModelVersion.calculatorVersion,
      status: "READY",
      calculator: { id: c, name: "Example" },
    },
  },
};
export const accepted = {
  id: c,
  calculatorVersionId: v,
  version: 2,
  status: "DRAFT",
  source: "TRAINING",
  parentModelId: m,
  trainingRunId: id,
  createdAt: timestamp,
  updatedAt: timestamp,
  createdBy: c,
  updatedBy: c,
  ...result.proposedFormula,
};
