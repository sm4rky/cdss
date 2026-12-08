import { useAuth } from 'react-oidc-context';
import { useCurrentUser } from '@/hooks/use-current-user.ts';
import { PublicLayout } from '@/layouts/public-layout.tsx';
import { ClinicianLayout } from '@/layouts/clinician-layout.tsx';

export function ApplicationLayout() {
  const auth = useAuth();
  const currentUser = useCurrentUser();

  // This shared route stays mounted during page navigation, so role lookup is not repeated.
  if (auth.isLoading || (auth.isAuthenticated && currentUser.isPending))
    return null;

  // Background query failures must not leave cached clinician privileges active.
  const user =
    auth.isAuthenticated && currentUser.isSuccess
      ? currentUser.data
      : undefined;
  const context = { isAuthenticated: auth.isAuthenticated, user };
  const Layout = user?.role === 'CLINICIAN' ? ClinicianLayout : PublicLayout;
  return <Layout context={context} />;
}
