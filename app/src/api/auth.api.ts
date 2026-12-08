import { appUserSchema } from '@/schemas/auth.schema.ts';
import type { AppUser } from '@/types/auth.ts';
import { apiClient, getApiStatus } from '@/api/api-client.ts';

export async function getCurrentUser(
  accessToken: string,
  signal?: AbortSignal,
): Promise<AppUser> {
  const { data } = await apiClient.get<unknown>('/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });

  return appUserSchema.parse(data);
}

export async function ensureCurrentUser(
  accessToken: string,
  signal?: AbortSignal,
): Promise<AppUser> {
  const { data } = await apiClient.post<unknown>(
    '/auth/ensure',
    {},
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal,
    },
  );

  return appUserSchema.parse(data);
}

export async function getOrEnsureCurrentUser(
  accessToken: string,
  signal?: AbortSignal,
): Promise<AppUser> {
  try {
    return await getCurrentUser(accessToken, signal);
  } catch (error) {
    if (getApiStatus(error) !== 404) throw error;
    return ensureCurrentUser(accessToken, signal);
  }
}
