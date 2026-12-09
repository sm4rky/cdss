import { useQuery } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { getApiStatus } from '@/api/api-client';
import { getOrEnsureCurrentUser } from '@/api/auth.api';

export const currentUserQueryKey = ['auth', 'me'] as const;

export function useCurrentUser(refetchOnMount = true) {
  const auth = useAuth();
  const user = auth.user;

  return useQuery({
    queryKey: [...currentUserQueryKey, user?.profile.sub],
    enabled: !auth.isLoading && auth.isAuthenticated && !!user?.access_token,
    staleTime: 0,
    refetchOnMount,
    gcTime: 5 * 60_000,
    retry: false,

    queryFn: async ({ signal }) => {
      if (!user?.access_token) {
        throw new Error('An access token is required.');
      }

      try {
        return await getOrEnsureCurrentUser(user.access_token, signal);
      } catch (error) {
        if (
          getApiStatus(error) !== 401 ||
          !user.refresh_token ||
          signal.aborted
        ) {
          throw error;
        }

        // Renew once, then retry with the new token.
        const nextUser = await auth.signinSilent();

        if (
          !nextUser?.access_token ||
          nextUser.profile.sub !== user.profile.sub ||
          signal.aborted
        ) {
          throw error;
        }

        // A failure on this second attempt is returned to the caller, not retried.
        return getOrEnsureCurrentUser(nextUser.access_token, signal);
      }
    },
  });
}
