import { apiClient } from '@/api/api-client';
import * as s from '@/schemas/push.schema';

const config = (token: string, signal?: AbortSignal) => {
  if (!token.trim()) throw new Error('An access token is required');
  return { headers: { Authorization: `Bearer ${token}` }, signal };
};

export async function getPushConfig(token: string, signal?: AbortSignal) {
  const response = await apiClient.get<unknown>(
    '/push/config',
    config(token, signal),
  );
  return s.pushConfigSchema.parse(response.data);
}

export async function registerPushSubscription(
  token: string,
  body: s.RegisterPushSubscriptionRequest,
  signal?: AbortSignal,
) {
  const response = await apiClient.post<unknown>(
    '/push/subscriptions',
    s.registerPushSubscriptionSchema.parse(body),
    config(token, signal),
  );
  return s.registeredPushSubscriptionSchema.parse(response.data);
}

export async function unregisterPushSubscription(
  token: string,
  body: s.PushEndpointRequest,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.delete('/push/subscriptions', {
    ...config(token, signal),
    data: s.pushEndpointSchema.parse(body),
  });
}
