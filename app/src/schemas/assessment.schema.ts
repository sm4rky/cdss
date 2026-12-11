import { z } from 'zod';
import {
  paginationQuerySchema,
  paginatedSchema,
} from '@/schemas/pagination.schema';
import { questionTypeSchema } from '@/schemas/calculator-management.schema';
const option = z.object({
  id: z.uuid(),
  label: z.string(),
  position: z.number().int(),
});
export const assessmentQuestionSchema = z.object({
  id: z.uuid(),
  prompt: z.string(),
  type: questionTypeSchema,
  position: z.number().int(),
  options: z.array(option),
});
export const assessmentFormSchema = z.object({
  calculatorId: z.uuid(),
  calculatorName: z.string(),
  calculatorVersionId: z.uuid(),
  modelVersionId: z.uuid(),
  questions: z.array(assessmentQuestionSchema),
});
export const answerSchema = z.strictObject({
  questionId: z.uuid(),
  value: z.union([z.boolean(), z.uuid(), z.array(z.uuid())]),
});
export const assessmentRequestSchema = z.strictObject({
  modelVersionId: z.uuid(),
  answers: z.array(answerSchema),
});
const decision = z.object({ id: z.uuid(), label: z.string() });
const score = z.string().regex(/^\d+(\.\d{1,4})?$/);
export const previewSchema = z.object({
  calculatorId: z.uuid(),
  calculatorVersionId: z.uuid(),
  modelVersionId: z.uuid(),
  score,
  decision,
});
export const submittedAssessmentSchema = previewSchema.extend({
  id: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
});
const modelSummary = z.object({
  id: z.uuid(),
  version: z.number().int(),
  calculatorVersion: z.object({
    id: z.uuid(),
    version: z.number().int(),
    calculator: z.object({ id: z.uuid(), name: z.string() }),
  }),
});
export const historyItemSchema = z.object({
  id: z.uuid(),
  user: z.object({ id: z.uuid(), name: z.string().nullable() }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  score,
  decisionOption: decision,
  modelVersion: modelSummary,
  hasFeedback: z.boolean(),
});
export const historySchema = paginatedSchema(
  historyItemSchema.extend({ feedbackCount: z.number().int().nonnegative() }),
);
export const feedbackSchema = z.object({
  id: z.uuid(),
  assessmentId: z.uuid(),
  reviewerId: z.uuid(),
  decisionOptionId: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const assessmentDetailSchema = historyItemSchema.extend({
  modelVersionId: z.uuid(),
  answers: z.array(answerSchema),
  modelVersion: modelSummary.extend({
    calculatorVersion: modelSummary.shape.calculatorVersion.extend({
      questions: z.array(assessmentQuestionSchema),
      decisionOptions: z.array(option),
    }),
  }),
  feedbackSummary: z.array(
    z.object({
      decisionOptionId: z.uuid(),
      count: z.number().int().nonnegative(),
    }),
  ),
  myFeedback: feedbackSchema.nullable(),
});
export const statsSchema = z
  .object({
    totalSubmitted: z.number().int().nonnegative(),
    totalWithFeedback: z.number().int().nonnegative(),
    days: z.array(
      z.object({
        date: z.iso.date(),
        submitted: z.number().int().nonnegative(),
        withFeedback: z.number().int().nonnegative(),
      }),
    ),
  })
  .superRefine((stats, context) => {
    const dates = new Set(stats.days.map((day) => day.date));
    if (
      dates.size !== stats.days.length ||
      stats.totalWithFeedback > stats.totalSubmitted ||
      stats.days.some((day) => day.withFeedback > day.submitted) ||
      stats.days.reduce((total, day) => total + day.submitted, 0) !==
        stats.totalSubmitted ||
      stats.days.reduce((total, day) => total + day.withFeedback, 0) !==
        stats.totalWithFeedback
    )
      context.addIssue({
        code: 'custom',
        message: 'Inconsistent assessment statistics',
      });
  });
export type AssessmentForm = z.infer<typeof assessmentFormSchema>;
export type AssessmentAnswer = z.infer<typeof answerSchema>;
export type AssessmentRequest = z.infer<typeof assessmentRequestSchema>;
export type AssessmentPreview = z.infer<typeof previewSchema>;
export type SubmittedAssessment = z.infer<typeof submittedAssessmentSchema>;
export type AssessmentDetail = z.infer<typeof assessmentDetailSchema>;

export const feedbackRequestSchema = z.strictObject({
  decisionOptionId: z.uuid(),
});
const utcDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, 'Invalid UTC calendar date');
const scopeFilters = {
  calculatorId: z.uuid().optional(),
  calculatorVersionId: z.uuid().optional(),
  modelVersionId: z.uuid().optional(),
  from: utcDate.optional(),
  to: utcDate.optional(),
};
const orderedDates = (q: { from?: string; to?: string }) =>
  !q.from || !q.to || q.from <= q.to;
export const assessmentStatsQuerySchema = z
  .strictObject(scopeFilters)
  .refine(orderedDates, {
    message: 'from must be on or before to',
    path: ['to'],
  });
export const assessmentListQuerySchema = paginationQuerySchema
  .extend({
    ...scopeFilters,
    decisionOptionId: z.uuid().optional(),
    search: z.string().trim().max(200).optional(),
    hasFeedback: z.enum(['true', 'false']).optional(),
    sortBy: z.enum(['createdAt', 'score']).default('createdAt'),
    sortDirection: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine(orderedDates, {
    message: 'from must be on or before to',
    path: ['to'],
  });
export type AssessmentListQuery = z.input<typeof assessmentListQuerySchema>;
export type AssessmentStatsQuery = z.input<typeof assessmentStatsQuerySchema>;
export type FeedbackRequest = z.input<typeof feedbackRequestSchema>;
export type AssessmentHistory = z.infer<typeof historySchema>;
export type AssessmentStats = z.infer<typeof statsSchema>;
export type Feedback = z.infer<typeof feedbackSchema>;

// Extra display context is captured from the form at submission time, not fetched
// from the current publication. It is frontend cache metadata, not an API DTO.
export const assessmentResultSchema = submittedAssessmentSchema.extend({
  context: z
    .object({
      calculatorName: z.string(),
      questionnaireVersion: z.number().int().positive(),
      answeredQuestions: z.number().int().nonnegative(),
      totalQuestions: z.number().int().nonnegative(),
    })
    .optional(),
});
export type AssessmentResult = z.infer<typeof assessmentResultSchema>;
