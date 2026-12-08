import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { getCognitoLogoutUrl } from '@/lib/cognito-logout';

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
