import { z } from 'zod';
import { apiClient } from '@/api/api-client';
import * as s from '@/schemas/notifications.schema';

const config = (token: string, signal?: AbortSignal) => {
  if (!token.trim()) throw new Error('An access token is required');
  return { headers: { Authorization: `Bearer ${token}` }, signal };
};

export async function getNotifications(
  token: string,
  query: s.NotificationsQuery = {},
  signal?: AbortSignal,
) {
  const response = await apiClient.get<unknown>('/notifications', {
    ...config(token, signal),
    params: s.notificationsQuerySchema.parse(query),
  });
  return s.notificationsPageSchema.parse(response.data);
}

export async function markNotificationRead(
  token: string,
  id: string,
  signal?: AbortSignal,
) {
  const response = await apiClient.post<unknown>(
    `/notifications/${z.uuid().parse(id)}/read`,
    {},
    config(token, signal),
  );
  return s.readNotificationSchema.parse(response.data);
}
