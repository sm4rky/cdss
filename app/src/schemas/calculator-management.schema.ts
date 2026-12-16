import { z } from 'zod';
import {
  paginationQuerySchema,
  paginatedSchema,
} from '@/schemas/pagination.schema';

export const versionStatusSchema = z.enum(['DRAFT', 'READY']);
export const questionTypeSchema = z.enum([
  'YES_NO',
  'SINGLE_SELECT',
  'MULTI_SELECT',
  'NUMBER',
]);
export const scoringMethodSchema = z.enum([
  'YES_NO',
  'SINGLE_OPTION',
  'SUM_SELECTED',
  'ANY_SELECTED',
]);
export const modelSourceSchema = z.enum([
  'MANUAL',
  'TRAINING',
  'TRAINING_EDITED',
]);
const audit = {
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  createdBy: z.uuid(),
  updatedBy: z.uuid(),
};
const text = z.string().trim().min(1);
const position = z.number().int().min(1).max(2147483647);
export const calculatorNameSchema = z.strictObject({ name: text });
export const createQuestionnaireSchema = z.strictObject({
  sourceVersionId: z.uuid().optional(),
});
export const createModelSchema = z.strictObject({
  sourceModelVersionId: z.uuid().optional(),
});
export const publicationRequestSchema = z.strictObject({
  modelVersionId: z.uuid().nullable(),
});
export const questionnaireOptionRequestSchema = z.strictObject({
  id: z.uuid().optional(),
  label: text,
  position,
});
export const questionRequestSchema = z.strictObject({
  id: z.uuid().optional(),
  prompt: text,
  type: questionTypeSchema,
  position,
  options: z.array(questionnaireOptionRequestSchema),
});
export const questionnaireRequestSchema = z.strictObject({
  questions: z.array(questionRequestSchema),
  decisionOptions: z.array(questionnaireOptionRequestSchema),
});
// Decimal values stay strings end to end. These bounds match the Prisma columns.
export const questionWeightSchema = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,2})?$/)
  .refine((v) => Number(v) <= 100, 'Weight must be between 0 and 100');
export const relativeWeightSchema = z.string().regex(/^\d{1,12}(\.\d{1,6})?$/);
export const optionWeightSchema = questionWeightSchema;
export const minScoreSchema = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,4})?$/)
  .refine((v) => Number(v) <= 100, 'Threshold must be between 0 and 100');
export const optionRuleSchema = z.strictObject({
  questionOptionId: z.uuid(),
  weight: optionWeightSchema,
});
export const questionRuleSchema = z.strictObject({
  questionId: z.uuid(),
  weight: questionWeightSchema,
  scoringMethod: scoringMethodSchema,
  optionRules: z.array(optionRuleSchema),
});
export const decisionRuleSchema = z.strictObject({
  decisionOptionId: z.uuid(),
  minScore: minScoreSchema,
});
// Incomplete arrays are valid drafts; completeness and totals are checked by confirm.
export const scoringRequestSchema = z.strictObject({
  questionRules: z.array(questionRuleSchema),
  decisionRules: z.array(decisionRuleSchema),
});
// Frozen reports can contain legacy ratios; new scoring requests only accept percentages.
export const storedScoringFormulaSchema = scoringRequestSchema.extend({
  questionRules: z.array(questionRuleSchema.extend({
    optionRules: z.array(optionRuleSchema.extend({ weight: relativeWeightSchema })),
  })),
});
export const questionnaireSummarySchema = z.object({
  id: z.uuid(),
  calculatorId: z.uuid(),
  version: z.number().int().positive(),
  status: versionStatusSchema,
  ...audit,
});
export const modelSummarySchema = z.object({
  id: z.uuid(),
  calculatorVersionId: z.uuid(),
  version: z.number().int().positive(),
  status: versionStatusSchema,
  source: modelSourceSchema,
  parentModelId: z.uuid().nullable(),
  trainingRunId: z.uuid().nullable(),
  ...audit,
});
export const publicationSchema = z.object({
  modelVersionId: z.uuid(),
  modelVersion: z.number().int().positive(),
  calculatorVersionId: z.uuid(),
  version: z.number().int().positive(),
});
export const managedCalculatorSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  publicModelVersionId: z.uuid().nullable(),
  publication: publicationSchema.nullable(),
  versions: z.array(questionnaireSummarySchema).optional(),
  ...audit,
});
const optionResponse = z.object({ id: z.uuid(), label: z.string(), position });
export const questionnaireSchema = questionnaireSummarySchema.extend({
  questions: z.array(
    z.object({
      id: z.uuid(),
      prompt: z.string(),
      type: questionTypeSchema,
      position,
      options: z.array(optionResponse),
    }),
  ),
  decisionOptions: z.array(optionResponse),
  modelVersions: z.array(modelSummarySchema),
});
export const modelSchema = modelSummarySchema.extend({
  questionRules: z.array(questionRuleSchema),
  decisionRules: z.array(decisionRuleSchema),
});
export const managedCalculatorsPageSchema = paginatedSchema(
  managedCalculatorSchema,
).extend({
  counts: z.object({
    all: z.number().int().nonnegative(),
    published: z.number().int().nonnegative(),
    unpublished: z.number().int().nonnegative(),
  }),
});
export const calculatorDetailSchema = managedCalculatorSchema.extend({
  versions: z.array(questionnaireSummarySchema),
});
export const calculatorListQuerySchema = paginationQuerySchema.extend({
  publication: z.enum(['all', 'published', 'unpublished']).default('all'),
  search: z.string().trim().max(200).optional(),
  sortBy: z.enum(['name', 'updatedAt']).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});
export type CalculatorListQuery = z.input<typeof calculatorListQuerySchema>;
export type CalculatorDetail = z.infer<typeof calculatorDetailSchema>;
export type CalculatorNameRequest = z.infer<typeof calculatorNameSchema>;
export type CreateQuestionnaireRequest = z.infer<
  typeof createQuestionnaireSchema
>;
export type CreateModelRequest = z.infer<typeof createModelSchema>;
export type PublicationRequest = z.infer<typeof publicationRequestSchema>;
export type QuestionnaireRequest = z.infer<typeof questionnaireRequestSchema>;
export type ScoringRequest = z.infer<typeof scoringRequestSchema>;
export type ManagedCalculator = z.infer<typeof managedCalculatorSchema>;
export type Questionnaire = z.infer<typeof questionnaireSchema>;
export type QuestionnaireSummary = z.infer<typeof questionnaireSummarySchema>;
export type Model = z.infer<typeof modelSchema>;
export type ModelSummary = z.infer<typeof modelSummarySchema>;
export type ManagedCalculatorsPage = z.infer<
  typeof managedCalculatorsPageSchema
>;
export type VersionStatus = z.infer<typeof versionStatusSchema>;
export type QuestionType = z.infer<typeof questionTypeSchema>;
export type ScoringMethod = z.infer<typeof scoringMethodSchema>;
export type ModelSource = z.infer<typeof modelSourceSchema>;
export type Publication = z.infer<typeof publicationSchema>;
export type QuestionRule = z.infer<typeof questionRuleSchema>;
export type OptionRule = z.infer<typeof optionRuleSchema>;
export type DecisionRule = z.infer<typeof decisionRuleSchema>;

export const assessmentSummarySchema = z
  .object({
    totalSubmitted: z.number().int().nonnegative(),
    totalWithFeedback: z.number().int().nonnegative(),
  })
  .refine((value) => value.totalWithFeedback <= value.totalSubmitted, {
    message: "Feedback assessments cannot exceed total assessments",
  });
export const calculatorDetailsSchema = calculatorDetailSchema.extend({
  assessmentSummary: assessmentSummarySchema,
});
export const questionnaireDetailsSchema = questionnaireSchema.extend({
  assessmentSummary: assessmentSummarySchema,
});
export const modelDetailsSchema = modelSchema.extend({
  assessmentSummary: assessmentSummarySchema,
});
export type AssessmentSummary = z.infer<typeof assessmentSummarySchema>;
export type CalculatorDetails = z.infer<typeof calculatorDetailsSchema>;
export type QuestionnaireDetails = z.infer<typeof questionnaireDetailsSchema>;
export type ModelDetails = z.infer<typeof modelDetailsSchema>;
