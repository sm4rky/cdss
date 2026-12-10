import axios from 'axios';
import { z } from 'zod';
import {
  assessmentRequestSchema,
  type AssessmentForm,
  type AssessmentRequest,
} from '@/schemas/assessment.schema';
import type { AssessmentWorkflow } from '@/stores/assessment-workflow';
export function questionPath(
  workflow: Pick<AssessmentWorkflow, 'calculatorId' | 'calculatorVersionId'>,
  position: number,
) {
  return `/calculators/${workflow.calculatorId}/versions/${workflow.calculatorVersionId}/questions/${position}`;
}
export function isWorkflowPath(path: string, workflow: AssessmentWorkflow) {
  const prefix = `/calculators/${workflow.calculatorId}/versions/${workflow.calculatorVersionId}/questions/`;
  return (
    path.startsWith(prefix) && /^[1-9]\d*$/.test(path.slice(prefix.length))
  );
}
export function orderedQuestions(form: AssessmentForm) {
  return [...form.questions].sort((a, b) => a.position - b.position);
}
export function buildAssessmentRequest(
  form: AssessmentForm,
  workflow: AssessmentWorkflow,
): AssessmentRequest {
  if (
    form.calculatorId !== workflow.calculatorId ||
    form.calculatorVersionId !== workflow.calculatorVersionId ||
    form.modelVersionId !== workflow.modelVersionId
  )
    throw new Error('The assessment version does not match.');
  if (!form.questions.length)
    throw new Error('This questionnaire has no questions.');
  const answers = Object.entries(workflow.answers).map(
    ([questionId, value]) => {
      const question = form.questions.find((q) => q.id === questionId);
      if (!question)
        throw new Error('An answer does not belong to this questionnaire.');
      if (question.type === 'YES_NO') {
        if (typeof value !== 'boolean') throw new Error('Choose Yes or No.');
      } else if (
        question.type === 'SINGLE_SELECT' ||
        question.type === 'MULTI_SELECT'
      ) {
        const selected =
          question.type === 'SINGLE_SELECT' && typeof value === 'string'
            ? [value]
            : question.type === 'MULTI_SELECT' && Array.isArray(value)
              ? value
              : null;
        if (
          !selected ||
          new Set(selected).size !== selected.length ||
          selected.some((id) => !question.options.some((o) => o.id === id))
        )
          throw new Error('Choose a valid option.');
      } else
        throw new Error(
          'Numeric questions are not supported by this calculator service.',
        );
      return { questionId, value };
    },
  );
  if (form.questions.some((q) => q.type === 'NUMBER'))
    throw new Error(
      'Numeric questions are not supported by this calculator service.',
    );
  return assessmentRequestSchema.parse({
    modelVersionId: workflow.modelVersionId,
    answers,
  });
}
export function getQuestionnaireError(error: unknown): {
  message: string;
  restart: boolean;
} {
  if (axios.isAxiosError(error)) {
    const parsed = z
      .object({ code: z.string().optional() })
      .safeParse(error.response?.data);
    if (parsed.success && parsed.data.code === 'MODEL_VERSION_CHANGED')
      return {
        message:
          'The published calculator has changed. Your answers are still here. Return to calculators to start a new assessment.',
        restart: true,
      };
    if (parsed.success && parsed.data.code === 'USER_NOT_INITIALIZED')
      return {
        message:
          'Your account could not be initialized. Return to calculators and try again.',
        restart: false,
      };
    if (error.response?.status === 401)
      return {
        message:
          'Your session has expired. Return to calculators and sign in again.',
        restart: false,
      };
    if (error.response?.status === 404 || error.response?.status === 409)
      return {
        message:
          'This questionnaire or model is no longer available. Return to calculators to start again.',
        restart: true,
      };
  }
  return {
    message:
      'The assessment could not be completed. Your answers have been kept. Please try again.',
    restart: false,
  };
}
