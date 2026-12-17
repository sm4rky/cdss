import { useMutation, useQuery } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { useCurrentUser } from '@/hooks/use-current-user';
import * as push from '@/api/push.api';
import type {
  PushEndpointRequest,
  RegisterPushSubscriptionRequest,
} from '@/schemas/push.schema';

export const pushKeys = {
  config: (subject: string) => ['push', subject, 'config'] as const,
  device: (subject: string) => ['push', subject, 'device'] as const,
};
function usePushAccess() {
  const auth = useAuth();
  const currentUser = useCurrentUser(false);
  return {
    token: auth.user?.access_token ?? '',
    subject: auth.user?.profile.sub ?? 'anonymous',
    enabled:
      !auth.isLoading &&
      auth.isAuthenticated &&
      !!auth.user?.access_token &&
      currentUser.isSuccess,
  };
}

export function usePushConfig(options: { enabled?: boolean } = {}) {
  const access = usePushAccess();
  return useQuery({
    queryKey: pushKeys.config(access.subject),
    queryFn: ({ signal }) => push.getPushConfig(access.token, signal),
    enabled: access.enabled && (options.enabled ?? true),
    retry: false,
  });
}

export function useRegisterPushSubscription() {
  const access = usePushAccess();
  return useMutation({
    mutationFn: (body: RegisterPushSubscriptionRequest) => {
      if (!access.enabled)
        throw new Error('A signed-in application account is required');
      return push.registerPushSubscription(access.token, body);
    },
    retry: false,
  });
}

export function useUnregisterPushSubscription() {
  const access = usePushAccess();
  return useMutation({
    mutationFn: (body: PushEndpointRequest) => {
      if (!access.enabled)
        throw new Error('A signed-in application account is required');
      return push.unregisterPushSubscription(access.token, body);
    },
    retry: false,
  });
}
