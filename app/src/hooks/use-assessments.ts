import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { skipToken } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/use-current-user';
import * as api from '@/api/assessments.api';
import {
  assessmentListQuerySchema,
  assessmentStatsQuerySchema,
  type AssessmentRequest,
  type AssessmentListQuery,
  type AssessmentStatsQuery,
  type FeedbackRequest,
  type AssessmentResult,
  type AssessmentDetail,
} from '@/schemas/assessment.schema';

export const assessmentKeys = {
  root: (subject: string) => ['assessments', subject] as const,
  form: (subject: string, c: string) =>
    ['assessment-form', subject, c] as const,
  workflowForm: (subject: string, c: string, workflowId: string) =>
    ['assessment-form', subject, c, 'workflow', workflowId] as const,
  result: (subject: string, id: string) =>
    ['assessment-result', subject, id] as const,
  list: (subject: string, query: AssessmentListQuery = {}) =>
    [
      'assessments',
      subject,
      'list',
      assessmentListQuerySchema.parse(query),
    ] as const,
  detail: (subject: string, a: string) =>
    ['assessments', subject, 'detail', a] as const,
  stats: (subject: string, query: AssessmentStatsQuery = {}) =>
    [
      'assessments',
      subject,
      'stats',
      assessmentStatsQuerySchema.parse(query),
    ] as const,
};
function useAssessmentAccess() {
  const auth = useAuth();
  const currentUser = useCurrentUser(false);
  const signedIn = auth.isAuthenticated;
  const enabled =
    !auth.isLoading &&
    (!signedIn || (!!auth.user?.access_token && currentUser.isSuccess));
  return {
    token: signedIn ? auth.user?.access_token : undefined,
    subject: signedIn ? (auth.user?.profile.sub ?? 'pending') : 'anonymous',
    enabled,
    clinician:
      enabled &&
      signedIn &&
      currentUser.isSuccess &&
      currentUser.data.role === 'CLINICIAN',
  };
}
export function useAssessmentForm(
  c: string,
  options: { workflowId?: string } = {},
) {
  const a = useAssessmentAccess();
  return useQuery({
    queryKey: options.workflowId
      ? assessmentKeys.workflowForm(a.subject, c, options.workflowId)
      : assessmentKeys.form(a.subject, c),
    queryFn: ({ signal }) => {
      // An active workflow can only use its in-memory snapshot. Never resolve
      // the current publication to replace a missing historical form.
      if (options.workflowId)
        throw new Error('The active questionnaire is no longer in memory.');
      return api.getAssessmentForm(a.token, c, signal);
    },
    enabled: a.enabled && !!c,
    staleTime: options.workflowId ? Infinity : 0,
    gcTime: options.workflowId ? Infinity : 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}
export function useAssessments(query: AssessmentListQuery = {}) {
  const a = useAssessmentAccess();
  return useQuery({
    queryKey: assessmentKeys.list(a.subject, query),
    queryFn: ({ signal }) => api.getAssessments(a.token ?? '', query, signal),
    enabled: a.clinician,
    retry: false,
  });
}
export function useAssessment(id: string) {
  const a = useAssessmentAccess();
  return useQuery({
    queryKey: assessmentKeys.detail(a.subject, id),
    queryFn: ({ signal }) => api.getAssessment(a.token ?? '', id, signal),
    enabled: a.clinician && !!id,
    retry: false,
  });
}
// Only the response from this account's own submit can populate this cache.
// Public users never fall back to clinician-only assessment retrieval.
export function useAssessmentResult(id: string) {
  const a = useAssessmentAccess();
  return useQuery<AssessmentResult>({
    queryKey: assessmentKeys.result(a.subject, id),
    queryFn: skipToken,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
export function useAssessmentStats(query: AssessmentStatsQuery = {}) {
  const a = useAssessmentAccess();
  return useQuery({
    queryKey: assessmentKeys.stats(a.subject, query),
    queryFn: ({ signal }) =>
      api.getAssessmentStats(a.token ?? '', query, signal),
    enabled: a.clinician,
    staleTime: 60_000,
    retry: false,
  });
}
export function usePreviewAssessment(c: string) {
  const a = useAssessmentAccess();
  return useMutation({
    mutationFn: (body: AssessmentRequest) => {
      if (!a.enabled) throw new Error('The account is not ready');
      return api.previewAssessment(a.token, c, body);
    },
    retry: false,
  });
}
export function useSubmitAssessment(c: string) {
  const a = useAssessmentAccess();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: AssessmentRequest) => {
      if (!a.enabled) throw new Error('The account is not ready');
      return api.submitAssessment(a.token, c, body);
    },
    retry: false,
    onMutate: () => ({ subject: a.subject }),
    onSuccess: async (_data, _variables, context) => {
      const root = assessmentKeys.root(context.subject);
      await client.cancelQueries({ queryKey: root });
      await client.invalidateQueries({ queryKey: root });
    },
  });
}
export function usePutMyFeedback(id: string) {
  const a = useAssessmentAccess();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: FeedbackRequest) => {
      if (!a.clinician)
        throw new Error('A signed-in CLINICIAN account is required');
      return api.putMyFeedback(a.token ?? '', id, body);
    },
    retry: false,
    onMutate: () => ({ subject: a.subject, assessmentId: id }),
    onSuccess: async (data, _variables, context) => {
      const root = assessmentKeys.root(context.subject);
      await client.cancelQueries({ queryKey: root });
      client.setQueryData<AssessmentDetail>(
        assessmentKeys.detail(context.subject, context.assessmentId),
        (old) => (old ? { ...old, myFeedback: data, hasFeedback: true } : old),
      );
      await client.invalidateQueries({ queryKey: root });
    },
  });
}
