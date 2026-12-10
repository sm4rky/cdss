import { create } from 'zustand';
import type { AssessmentAnswer } from '@/schemas/assessment.schema';
export interface AssessmentWorkflow {
  workflowId: string;
  subject: string;
  calculatorId: string;
  calculatorVersionId: string;
  modelVersionId: string;
  version: number;
  answers: Record<string, AssessmentAnswer['value']>;
  submitting: boolean;
}
interface WorkflowStore {
  active: AssessmentWorkflow | null;
  start: (
    metadata: Omit<AssessmentWorkflow, 'workflowId' | 'answers' | 'submitting'>,
  ) => string;
  answer: (
    workflowId: string,
    questionId: string,
    value: AssessmentAnswer['value'] | undefined,
  ) => void;
  setSubmitting: (workflowId: string, submitting: boolean) => void;
  clear: (workflowId?: string) => void;
}
// Only workflow metadata and answers live here. Form data stays in TanStack Query.
export const useAssessmentWorkflow = create<WorkflowStore>((set) => ({
  active: null,
  start: (metadata) => {
    const workflowId = crypto.randomUUID();
    set({
      active: { ...metadata, workflowId, answers: {}, submitting: false },
    });
    return workflowId;
  },
  answer: (workflowId, questionId, value) =>
    set((state) => {
      if (
        !state.active ||
        state.active.workflowId !== workflowId ||
        state.active.submitting
      )
        return state;
      const answers = { ...state.active.answers };
      if (value === undefined) delete answers[questionId];
      else answers[questionId] = value;
      return { active: { ...state.active, answers } };
    }),
  setSubmitting: (workflowId, submitting) =>
    set((state) =>
      state.active?.workflowId === workflowId
        ? { active: { ...state.active, submitting } }
        : state,
    ),
  clear: (workflowId) =>
    set((state) =>
      !workflowId || state.active?.workflowId === workflowId
        ? { active: null }
        : state,
    ),
}));
