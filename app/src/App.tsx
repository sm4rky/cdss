import { useAuth } from 'react-oidc-context';
import { Button } from '@/components/ui/button';
import { useLogin } from '@/hooks/use-login';

function App() {
  const { login } = useLogin();
  const { isLoading, isAuthenticated, activeNavigator, error } = useAuth();

  function handleLogin() {
    // Return to the current page after signing in.
    const { pathname, search, hash } = window.location;
    void login(`${pathname}${search}${hash}`);
  }

  return (
    <main className="space-y-4 p-6">
      <p>
        {isLoading
          ? 'Checking your sign-in status…'
          : `isAuthenticated = ${isAuthenticated}`}
      </p>

      {!isAuthenticated && (
        <Button
          type="button"
          disabled={isLoading || activeNavigator === 'signinRedirect'}
          onClick={handleLogin}
        >
          Sign in
        </Button>
      )}

      {error && <p role="alert">Sign-in failed. Please try again.</p>}
    </main>
  );
}

export default App;