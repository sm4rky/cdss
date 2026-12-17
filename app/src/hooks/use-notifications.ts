import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { useCurrentUser } from '@/hooks/use-current-user';
import * as notifications from '@/api/notifications.api';
import {
  notificationsQuerySchema,
  type NotificationsQuery,
} from '@/schemas/notifications.schema';

export const notificationKeys = {
  lists: (subject: string) => ['notifications', subject, 'list'] as const,
  list: (subject: string, query: NotificationsQuery = {}) =>
    [
      'notifications',
      subject,
      'list',
      notificationsQuerySchema.parse(query),
    ] as const,
};

function useNotificationAccess() {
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

export function useNotifications(
  query: NotificationsQuery = {},
  options: { enabled?: boolean } = {},
) {
  const access = useNotificationAccess();
  const params = notificationsQuerySchema.parse(query);
  return useQuery({
    queryKey: notificationKeys.list(access.subject, params),
    queryFn: ({ signal }) =>
      notifications.getNotifications(access.token, params, signal),
    enabled: access.enabled && (options.enabled ?? true),
    retry: false,
  });
}

export function useMarkNotificationRead() {
  const access = useNotificationAccess();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => {
      if (!access.enabled)
        throw new Error('A signed-in application account is required');
      return notifications.markNotificationRead(access.token, id);
    },
    retry: false,
    onMutate: () => ({ subject: access.subject }),
    onSuccess: async (_notification, _id, context) => {
      await client.invalidateQueries({
        queryKey: notificationKeys.lists(context.subject),
      });
    },
  });
}
