import { z } from "zod";
import {
  paginatedSchema,
  paginationQuerySchema,
} from "@/schemas/pagination.schema";
import {
  modelSchema,
  storedScoringFormulaSchema,
  versionStatusSchema,
} from "@/schemas/calculator-management.schema";

export const trainingStatusSchema = z.enum([
  "QUEUED",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
]);
export const trainingStatusChangedSchema = z.object({
  trainingRunId: z.uuid(),
  status: trainingStatusSchema,
});
export type TrainingStatusChanged = z.infer<typeof trainingStatusChangedSchema>;
export const trainingSplitSchema = z.enum(["TRAIN", "VALIDATION", "TEST"]);
const count = z.number().int().nonnegative();
const timestamp = z.iso.datetime({ offset: true });
const percentage = z.number().int().min(1).max(98);
export const trainingConfigSchema = z
  .strictObject({
    sourceModelVersionIds: z
      .array(z.uuid())
      .min(1)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Source models must be unique",
      )
      .optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    consensusThreshold: z.number().min(0.5).max(1),
    seed: z.number().int().min(0).max(4294967295),
    splitPercentages: z
      .strictObject({
        TRAIN: percentage,
        VALIDATION: percentage,
        TEST: percentage,
      })
      .refine(
        (s) => s.TRAIN + s.VALIDATION + s.TEST === 100,
        "Split percentages must sum to 100",
      ),
    ordinal: z.strictObject({
      businessOrderConfirmed: z.literal(true),
      decisionOptionIds: z
        .array(z.uuid())
        .min(2)
        .refine(
          (ids) => new Set(ids).size === ids.length,
          "Decision IDs must be unique",
        ),
    }),
  })
  .refine((c) => !c.from || !c.to || c.from <= c.to, {
    message: "From must be on or before To",
    path: ["to"],
  });
// Preview and create have the same wire request. The server resolves the actor.
export const createTrainingRunSchema = z.strictObject({
  calculatorVersionId: z.uuid(),
  baseModelVersionId: z.uuid(),
  config: trainingConfigSchema,
});
export const trainingPreviewSchema = z.object({
  consideredAssessmentCount: count,
  eligibleSampleCount: count,
  excludedCounts: z.object({
    tiedVotes: count,
    belowConsensusThreshold: count,
  }),
  labelCounts: z.array(z.object({ decisionOptionId: z.uuid(), count })),
  splitCounts: z.object({ TRAIN: count, VALIDATION: count, TEST: count }),
  canTrain: z.boolean(),
  reasons: z.array(
    z.object({
      code: z.literal("EMPTY_SPLITS"),
      splits: z.array(trainingSplitSchema),
    }),
  ),
});
export const createdTrainingRunSchema = z.object({
  id: z.uuid(),
  status: z.literal("QUEUED"),
  datasetFrozenAt: timestamp,
});
export const trainingListQuerySchema = paginationQuerySchema
  .extend({
    calculatorId: z.uuid().optional(),
    calculatorVersionId: z.uuid().optional(),
    baseModelVersionId: z.uuid().optional(),
    status: trainingStatusSchema.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sortBy: z.enum(["createdAt", "updatedAt", "status"]).default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (q) => !q.from || !q.to || q.from <= q.to,
    "from must be on or before to",
  );

const metrics = z.object({
  accuracy: z.number(),
  meanAbsoluteOrdinalError: z.number(),
  confusionMatrix: z.array(z.array(count)),
});
const bySplit = <T extends z.ZodType>(schema: T) =>
  z.object({ TRAIN: schema, VALIDATION: schema, TEST: schema });
const maxTie = z.object({
  questionId: z.uuid(),
  maxOptionIds: z.array(z.uuid()),
});
const candidate = z.object({
  penalty: z.number(),
  valid: z.boolean(),
  success: z.boolean().optional(),
  status: z.number().int().optional(),
  message: z.string().optional(),
  iterations: count.optional(),
  fitLoss: z.number().nullable().optional(),
  rejectionReason: z.string().optional(),
  validation: metrics.optional(),
  movement: z.number().optional(),
  singleOptionMaxTies: z.array(maxTie).optional(),
});
// Mirrors the stored worker report, including all splits and solver diagnostics.
export const trainingReportSchema = z.object({
  baseModelVersionId: z.uuid(),
  questionnaireVersionId: z.uuid(),
  selection: z.enum(["BASELINE_RETAINED", "CANDIDATE_SELECTED"]),
  reason: z.string(),
  selectedPenalty: z.number().nullable(),
  referenceLabels: z.string(),
  ordinalDecisionOptionIds: z.array(z.uuid()),
  confusionMatrixAxes: z.object({
    rows: z.literal("reference"),
    columns: z.literal("prediction"),
    order: z.array(z.uuid()),
  }),
  sampleCounts: bySplit(
    z.object({ total: count, byDecision: z.record(z.uuid(), count) }),
  ),
  baseline: bySplit(metrics),
  selected: bySplit(metrics),
  parameterChanges: z.array(
    z.object({
      questionId: z.uuid().optional(),
      questionOptionId: z.uuid().optional(),
      decisionOptionId: z.uuid().optional(),
      parameter: z.enum(["weight", "minScore"]),
      before: z.string(),
      after: z.string(),
    }),
  ),
  normalizedMovement: z.number(),
  singleOptionMaxTies: z.object({
    baseline: z.array(maxTie),
    selected: z.array(maxTie),
  }),
  solver: z.object({
    method: z.literal("SLSQP"),
    maxIterations: count,
    temperatureScorePoints: z.number(),
    candidates: z.array(candidate),
    globalOptimalityClaimed: z.literal(false),
  }),
});
const version = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});
const questionnaire = version.extend({ calculatorId: z.uuid() });
const baseModel = version.extend({
  calculatorVersionId: z.uuid(),
  calculatorVersion: questionnaire,
});
const resultModel = version.extend({ status: versionStatusSchema });
const runFields = {
  id: z.uuid(),
  baseModelVersionId: z.uuid(),
  requestedById: z.uuid(),
  status: trainingStatusSchema,
  stage: z.string().nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  startedAt: timestamp.nullable(),
  finishedAt: timestamp.nullable(),
  cancelRequestedAt: timestamp.nullable(),
  errorCode: z.string().nullable(),
};
export const trainingRunSummarySchema = z.object({
  ...runFields,
  baseModelVersion: baseModel,
  resultModel: resultModel.nullable(),
});
export const trainingRunsPageSchema = paginatedSchema(trainingRunSummarySchema);
export const trainingRunDetailSchema = z.object({
  ...runFields,
  config: trainingConfigSchema,
  datasetFrozenAt: timestamp.nullable(),
  proposedFormula: storedScoringFormulaSchema.nullable(),
  report: trainingReportSchema.nullable(),
  resultModel: resultModel.extend({ calculatorVersionId: z.uuid() }).nullable(),
  baseModelVersion: baseModel.extend({
    status: versionStatusSchema,
    calculatorVersion: questionnaire.extend({
      status: versionStatusSchema,
      calculator: z.object({ id: z.uuid(), name: z.string() }),
    }),
  }),
});
// Accept is idempotent: the linked model may already have been confirmed on a later call.
export const acceptedTrainingModelSchema = modelSchema;
export type TrainingStatus = z.infer<typeof trainingStatusSchema>;
export type TrainingSplit = z.infer<typeof trainingSplitSchema>;
export type TrainingConfig = z.infer<typeof trainingConfigSchema>;
export type CreateTrainingRunRequest = z.infer<typeof createTrainingRunSchema>;
export type TrainingPreview = z.infer<typeof trainingPreviewSchema>;
export type CreatedTrainingRun = z.infer<typeof createdTrainingRunSchema>;
export type TrainingListQuery = z.input<typeof trainingListQuerySchema>;
export type TrainingReport = z.infer<typeof trainingReportSchema>;
export type TrainingRunSummary = z.infer<typeof trainingRunSummarySchema>;
export type TrainingRunsPage = z.infer<typeof trainingRunsPageSchema>;
export type TrainingRunDetail = z.infer<typeof trainingRunDetailSchema>;
export type AcceptedTrainingModel = z.infer<typeof acceptedTrainingModelSchema>;
