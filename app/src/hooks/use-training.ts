import { z } from "zod";
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "react-oidc-context";
import { useCurrentUser } from "@/hooks/use-current-user";
import { calculatorManagementKeys } from "@/hooks/use-calculator-management";
import * as api from "@/api/training.api";
import {
  createTrainingRunSchema,
  trainingListQuerySchema,
  type CreateTrainingRunRequest,
  type TrainingListQuery,
} from "@/schemas/training.schema";

export const trainingKeys = {
  root: (subject: string) => ["training-runs", subject] as const,
  lists: (subject: string) => ["training-runs", subject, "list"] as const,
  list: (subject: string, query: TrainingListQuery = {}) =>
    [
      "training-runs",
      subject,
      "list",
      trainingListQuerySchema.parse(query),
    ] as const,
  detail: (subject: string, id: string) =>
    ["training-runs", subject, "detail", id] as const,
  details: (subject: string) => ["training-runs", subject, "detail"] as const,
  preview: (subject: string, body: CreateTrainingRunRequest | null) =>
    [
      "training-runs",
      subject,
      "preview",
      body === null ? null : createTrainingRunSchema.parse(body),
    ] as const,
};
function useTrainingAccess() {
  const auth = useAuth();
  const currentUser = useCurrentUser(false);
  return {
    token: auth.user?.access_token ?? "",
    subject: auth.user?.profile.sub ?? "anonymous",
    enabled:
      !auth.isLoading &&
      auth.isAuthenticated &&
      !!auth.user?.access_token &&
      currentUser.isSuccess &&
      currentUser.data.role === "CLINICIAN",
  };
}
export function useTrainingRuns(query: TrainingListQuery = {}) {
  const a = useTrainingAccess();
  const params = trainingListQuerySchema.parse(query);
  return useQuery({
    queryKey: trainingKeys.list(a.subject, params),
    queryFn: ({ signal }) => api.getTrainingRuns(a.token, params, signal),
    enabled: a.enabled,
    retry: false,
  });
}
export function useTrainingRun(id: string = "") {
  const a = useTrainingAccess();
  const valid = z.uuid().safeParse(id).success;
  return useQuery({
    queryKey: trainingKeys.detail(a.subject, id),
    queryFn: valid
      ? ({ signal }) => api.getTrainingRun(a.token, id, signal)
      : skipToken,
    enabled: a.enabled && valid,
    retry: false,
  });
}
// Caller supplies the validated/debounced config and controls when the read is enabled.
export function useTrainingPreview(
  body: CreateTrainingRunRequest | null,
  options: { enabled?: boolean } = {},
) {
  const a = useTrainingAccess();
  const parsed = createTrainingRunSchema.safeParse(body);
  const request = parsed.success ? parsed.data : null;
  return useQuery({
    queryKey: trainingKeys.preview(a.subject, request),
    queryFn: request
      ? ({ signal }) => api.previewTrainingRun(a.token, request, signal)
      : skipToken,
    enabled: a.enabled && request !== null && (options.enabled ?? true),
    retry: false,
  });
}
function useTrainingMutation<T, R extends { id: string }>(
  action: (token: string, body: T) => Promise<R>,
  runId?: string,
  affectsModels = false,
) {
  const a = useTrainingAccess();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: T) => {
      if (!a.enabled)
        throw new Error("A signed-in CLINICIAN account is required");
      return action(a.token, body);
    },
    retry: false,
    // Keep invalidation attached to the initiating account/run across rerenders and sign-out.
    onMutate: () => ({ subject: a.subject, runId, affectsModels }),
    onSuccess: async (data, _variables, context) => {
      await Promise.all([
        client.invalidateQueries({
          queryKey: trainingKeys.lists(context.subject),
        }),
        client.invalidateQueries({
          queryKey: trainingKeys.detail(
            context.subject,
            context.runId ?? data.id,
          ),
        }),
        ...(context.affectsModels
          ? [
              client.invalidateQueries({
                queryKey: calculatorManagementKeys.root(context.subject),
              }),
            ]
          : []),
      ]);
    },
  });
}
export function useCreateTrainingRun() {
  return useTrainingMutation((token, body: CreateTrainingRunRequest) =>
    api.createTrainingRun(token, body),
  );
}
export function useCancelTrainingRun(id: string) {
  return useTrainingMutation<
    void,
    Awaited<ReturnType<typeof api.cancelTrainingRun>>
  >((token) => api.cancelTrainingRun(token, id), id);
}
export function useAcceptTrainingRun(id: string) {
  return useTrainingMutation<
    void,
    Awaited<ReturnType<typeof api.acceptTrainingRun>>
  >((token) => api.acceptTrainingRun(token, id), id, true);
}
