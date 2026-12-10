import { useAuth } from 'react-oidc-context';
import { getPostLoginDestination } from '@/lib/auth-callback';

export function useLogin() {
  // Get the sign-in function from the AuthProvider in main.tsx.
  const { signinRedirect } = useAuth();

  // Call this when the user clicks a login button.
  function login(returnTo: string, options: { switchAccount?: boolean } = {}) {
    const target = new URL(
      getPostLoginDestination({ returnTo }, window.location.origin),
    );
    return signinRedirect({
      // Remember where to go after login.
      // The callback reads this value from user.state.
      state: { returnTo: `${target.pathname}${target.search}${target.hash}` },
      // Managed Cognito login reauthenticates; federated providers also
      // receive select_account instead of silently reusing the PUBLIC user.
      ...(options.switchAccount ? { prompt: 'login select_account' } : {}),
    });
  }

  return { login };
}
