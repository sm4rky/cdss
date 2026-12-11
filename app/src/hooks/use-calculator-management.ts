import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/use-current-user';
import * as api from '@/api/calculator-management.api';
import {
  calculatorListQuerySchema,
  type CalculatorListQuery,
} from '@/schemas/calculator-management.schema';
import type {
  CalculatorNameRequest,
  CreateQuestionnaireRequest,
  CreateModelRequest,
  QuestionnaireRequest,
  ScoringRequest,
  PublicationRequest,
} from '@/schemas/calculator-management.schema';

// Each account and each page has its own cache entry. Tokens never appear in keys.
export const calculatorManagementKeys = {
  root: (subject: string) => ['calculator-management', subject] as const,
  list: (subject: string, p: CalculatorListQuery = {}) =>
    [
      'calculator-management',
      subject,
      'list',
      calculatorListQuerySchema.parse(p),
    ] as const,
  calculator: (subject: string, c: string) =>
    ['calculator-management', subject, c] as const,
  questionnaire: (subject: string, c: string, v: string) =>
    ['calculator-management', subject, c, 'version', v] as const,
  model: (subject: string, c: string, v: string, m: string) =>
    ['calculator-management', subject, c, 'version', v, 'model', m] as const,
};
function useManagementAccess() {
  const auth = useAuth();
  const currentUser = useCurrentUser(false);
  return {
    token: auth.user?.access_token ?? '',
    subject: auth.user?.profile.sub ?? 'anonymous',
    enabled:
      !auth.isLoading &&
      auth.isAuthenticated &&
      !!auth.user?.access_token &&
      currentUser.isSuccess &&
      currentUser.data.role === 'CLINICIAN',
  };
}
export function useManagedCalculators(pagination: CalculatorListQuery = {}) {
  const a = useManagementAccess();
  return useQuery({
    queryKey: calculatorManagementKeys.list(a.subject, pagination),
    queryFn: ({ signal }) =>
      api.getManagedCalculators(a.token, pagination, signal),
    enabled: a.enabled,
    retry: false,
  });
}
export function useCalculator(c: string) {
  const a = useManagementAccess();
  return useQuery({
    queryKey: calculatorManagementKeys.calculator(a.subject, c),
    queryFn: ({ signal }) => api.getCalculator(a.token, c, signal),
    enabled: a.enabled && !!c,
    retry: false,
  });
}
// Paginated choices reuse the management endpoint without truncating at 100.
export function useCalculatorFilterOptions(enabled = true) {
  const a = useManagementAccess();
  return useInfiniteQuery({
    queryKey: [...calculatorManagementKeys.root(a.subject), 'filter-options'],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api.getManagedCalculators(
        a.token,
        {
          page: pageParam,
          pageSize: 100,
          sortBy: 'name',
          sortOrder: 'asc',
        },
        signal,
      ),
    getNextPageParam: (last) =>
      last.page < last.totalPages ? last.page + 1 : undefined,
    enabled: a.enabled && enabled,
    staleTime: 60_000,
    retry: false,
  });
}
export function useQuestionnaire(c: string, v: string) {
  const a = useManagementAccess();
  return useQuery({
    queryKey: calculatorManagementKeys.questionnaire(a.subject, c, v),
    queryFn: ({ signal }) => api.getQuestionnaire(a.token, c, v, signal),
    enabled: a.enabled && !!c && !!v,
    retry: false,
  });
}
export function useModel(c: string, v: string, m: string) {
  const a = useManagementAccess();
  return useQuery({
    queryKey: calculatorManagementKeys.model(a.subject, c, v, m),
    queryFn: ({ signal }) => api.getModel(a.token, c, v, m, signal),
    enabled: a.enabled && !!c && !!v && !!m,
    retry: false,
  });
}
function useManagementMutation<T, R>(
  action: (token: string, body: T) => Promise<R>,
  cacheKey: (subject: string, data: R) => readonly unknown[],
  affectsPublic = false,
) {
  const a = useManagementAccess();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: T) => {
      if (!a.enabled)
        throw new Error('A signed-in CLINICIAN account is required');
      return action(a.token, body);
    },
    retry: false,
    onMutate: () => ({ subject: a.subject, cacheKey }),
    onSuccess: async (data, _variables, context) => {
      const subject = context.subject;
      const root = calculatorManagementKeys.root(subject);
      await client.cancelQueries({ queryKey: root });
      client.setQueryData(context.cacheKey(subject, data), data);
      await Promise.all([
        client.invalidateQueries({ queryKey: root }),
        ...(affectsPublic
          ? [client.invalidateQueries({ queryKey: ['calculators', 'public'] })]
          : []),
      ]);
    },
  });
}
export function useCreateCalculator() {
  return useManagementMutation(
    (t, b: CalculatorNameRequest) => api.createCalculator(t, b),
    (s, data) => calculatorManagementKeys.calculator(s, data.id),
  );
}
export function useRenameCalculator(c: string) {
  return useManagementMutation(
    (t, b: CalculatorNameRequest) => api.renameCalculator(t, c, b),
    (s) => calculatorManagementKeys.calculator(s, c),
    true,
  );
}
export function useCreateQuestionnaire(c: string) {
  return useManagementMutation(
    (t, b: CreateQuestionnaireRequest) => api.createQuestionnaire(t, c, b),
    (s, data) => calculatorManagementKeys.questionnaire(s, c, data.id),
  );
}
export function useSaveQuestionnaire(c: string, v: string) {
  return useManagementMutation(
    (t, b: QuestionnaireRequest) => api.saveQuestionnaire(t, c, v, b),
    (s) => calculatorManagementKeys.questionnaire(s, c, v),
  );
}
export function useConfirmQuestionnaire(c: string, v: string) {
  return useManagementMutation<
    void,
    Awaited<ReturnType<typeof api.confirmQuestionnaire>>
  >(
    (t) => api.confirmQuestionnaire(t, c, v),
    (s) => calculatorManagementKeys.questionnaire(s, c, v),
  );
}
export function useCreateModel(c: string, v: string) {
  return useManagementMutation(
    (t, b: CreateModelRequest) => api.createModel(t, c, v, b),
    (s, data) => calculatorManagementKeys.model(s, c, v, data.id),
  );
}
export function useSaveModelScoring(c: string, v: string, m: string) {
  return useManagementMutation(
    (t, b: ScoringRequest) => api.saveModelScoring(t, c, v, m, b),
    (s) => calculatorManagementKeys.model(s, c, v, m),
  );
}
export function useConfirmModel(c: string, v: string, m: string) {
  return useManagementMutation<
    void,
    Awaited<ReturnType<typeof api.confirmModel>>
  >(
    (t) => api.confirmModel(t, c, v, m),
    (s) => calculatorManagementKeys.model(s, c, v, m),
  );
}
export function useCalculatorPublication(c: string) {
  return useManagementMutation(
    (t, b: PublicationRequest) => api.setCalculatorPublication(t, c, b),
    (s) => calculatorManagementKeys.calculator(s, c),
    true,
  );
}
