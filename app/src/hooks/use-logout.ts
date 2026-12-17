import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { getCognitoLogoutUrl } from '@/lib/cognito-logout';
import { unregisterPushSubscription } from '@/api/push.api';
import {
  browserSubscription,
  clearForeignPush,
  removeDevicePush,
} from '@/lib/browser-push';

export function useLogout() {
  const auth = useAuth();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    retry: false,
    mutationFn: async () => {
      const logoutUrl = getCognitoLogoutUrl(
        import.meta.env.VITE_COGNITO_DOMAIN,
        auth.settings.client_id,
        new URL('/', window.location.origin).href,
      );

      const accessToken = auth.user?.access_token;
      if (accessToken) {
        try {
          await removeDevicePush((body) =>
            unregisterPushSubscription(accessToken, body),
          );
        } catch (error) {
          // If native unsubscribe succeeded, an unavailable API must not trap sign-out.
          if (await browserSubscription()) throw error;
        }
      } else await clearForeignPush(null);
      auth.stopSilentRenew();
      await auth.removeUser();
      await queryClient.cancelQueries();
      queryClient.removeQueries();
      // Cognito requires a browser redirect, not an API fetch or an OIDC callback route.
      window.location.replace(logoutUrl);
    },
  });

  return {
    logout: mutation.mutateAsync,
    isSigningOut: mutation.isPending,
    error: mutation.error,
  };
}
