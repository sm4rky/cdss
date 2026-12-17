import { useAuth } from 'react-oidc-context';
import { Outlet } from 'react-router-dom';
import { useCurrentUser } from '@/hooks/use-current-user.ts';
import { usePushAccount } from '@/hooks/use-push-account';

export function ApplicationLayout() {
  const auth = useAuth();
  const currentUser = useCurrentUser();
  usePushAccount(
    auth.isLoading
      ? undefined
      : auth.isAuthenticated
        ? auth.user?.profile.sub
        : null,
  );

  // This shared route stays mounted during page navigation, so role lookup is not repeated.
  if (auth.isLoading || (auth.isAuthenticated && currentUser.isPending))
    return null;

  // Background query failures must not leave cached clinician privileges active.
  const user =
    auth.isAuthenticated && currentUser.isSuccess
      ? currentUser.data
      : undefined;
  const context = { isAuthenticated: auth.isAuthenticated, user };
  return <Outlet context={context} />;
}
