import { createTrainingRunSchema } from "@/schemas/training.schema";
export const trainingDatasetDefaults = {
  calculatorId: "",
  calculatorVersionId: "",
  baseModelVersionId: "",
  sourceModelVersionIds: [] as string[],
  from: "",
  to: "",
  consensusPercent: 75,
  TRAIN: 70,
  VALIDATION: 15,
  TEST: 15,
  seed: 42,
};
export type TrainingDatasetValues = typeof trainingDatasetDefaults;
export function parseTrainingDataset(
  values: TrainingDatasetValues,
  decisionOptionIds: string[],
) {
  return createTrainingRunSchema.safeParse({
    calculatorVersionId: values.calculatorVersionId,
    baseModelVersionId: values.baseModelVersionId,
    config: {
      sourceModelVersionIds: values.sourceModelVersionIds,
      from: values.from || undefined,
      to: values.to || undefined,
      consensusThreshold: values.consensusPercent / 100,
      seed: values.seed,
      splitPercentages: {
        TRAIN: values.TRAIN,
        VALIDATION: values.VALIDATION,
        TEST: values.TEST,
      },
      ordinal: {
        businessOrderConfirmed: true,
        decisionOptionIds,
      },
    },
  });
}
// Map the shared request validator's paths back to visible form controls.
export const trainingDatasetErrorFields: Record<
  string,
  keyof TrainingDatasetValues
> = {
  calculatorVersionId: "calculatorVersionId",
  baseModelVersionId: "baseModelVersionId",
  "config.sourceModelVersionIds": "sourceModelVersionIds",
  "config.from": "from",
  "config.to": "to",
  "config.consensusThreshold": "consensusPercent",
  "config.seed": "seed",
  "config.splitPercentages.TRAIN": "TRAIN",
  "config.splitPercentages.VALIDATION": "VALIDATION",
  "config.splitPercentages.TEST": "TEST",
};
