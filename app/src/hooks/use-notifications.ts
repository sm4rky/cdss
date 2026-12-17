import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { useCurrentUser } from '@/hooks/use-current-user';
import * as notifications from '@/api/notifications.api';
import {
  notificationsQuerySchema,
  type NotificationsQuery,
  type NotificationsPage,
  type AppNotification,
} from '@/schemas/notifications.schema';

export const notificationKeys = {
  lists: (subject: string) => ['notifications', subject, 'list'] as const,
  infinite: (subject: string) =>
    ['notifications', subject, 'list', 'infinite'] as const,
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

export function useNotificationFeed(enabled: boolean) {
  const access = useNotificationAccess();
  return useInfiniteQuery({
    queryKey: notificationKeys.infinite(access.subject),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      notifications.getNotifications(
        access.token,
        { page: pageParam, pageSize: 10 },
        signal,
      ),
    getNextPageParam: (last) =>
      last.page < last.totalPages ? last.page + 1 : undefined,
    enabled: access.enabled && enabled,
    retry: false,
  });
}

type InboxCache = NotificationsPage | InfiniteData<NotificationsPage>;
function updateItem(
  cache: InboxCache | undefined,
  id: string,
  change: (item: AppNotification) => AppNotification,
): InboxCache | undefined {
  if (!cache) return cache;
  const page = (value: NotificationsPage) => ({
    ...value,
    items: value.items.map((item) => (item.id === id ? change(item) : item)),
  });
  return 'pages' in cache
    ? { ...cache, pages: cache.pages.map(page) }
    : page(cache);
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
    onMutate: async (id) => {
      if (!access.enabled)
        throw new Error('A signed-in application account is required');
      const subject = access.subject;
      await client.cancelQueries({ queryKey: notificationKeys.lists(subject) });
      const previous = client.getQueriesData<InboxCache>({
        queryKey: notificationKeys.lists(subject),
      });
      const optimisticAt = new Date().toISOString();
      for (const [key] of previous)
        client.setQueryData<InboxCache>(key, (old) =>
          updateItem(old, id, (item) => ({
            ...item,
            readAt: item.readAt ?? optimisticAt,
          })),
        );
      return { subject, previous, optimisticAt };
    },
    onError: (_error, id, context) => {
      for (const [key, before] of context?.previous ?? []) {
        const pages = before && ('pages' in before ? before.pages : [before]);
        const original = pages
          ?.flatMap((page) => page.items)
          .find((item) => item.id === id);
        if (original)
          client.setQueryData<InboxCache>(key, (old) =>
            updateItem(old, id, (item) =>
              item.readAt === context?.optimisticAt
                ? { ...item, readAt: original.readAt }
                : item,
            ),
          );
      }
    },
    onSuccess: async (notification, id, context) => {
      if (!context) return;
      client.setQueriesData<InboxCache>(
        { queryKey: notificationKeys.lists(context.subject) },
        (old) => updateItem(old, id, () => notification),
      );
      await client.invalidateQueries({
        queryKey: notificationKeys.lists(context.subject),
      });
    },
  });
}
