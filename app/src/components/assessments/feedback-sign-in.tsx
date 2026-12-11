import { useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { useLogin } from '@/hooks/use-login';
import { Button } from '@/components/ui/button';

export function FeedbackSignIn({ returnTo }: { returnTo: string }) {
  const auth = useAuth();
  const { login } = useLogin();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signIn() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await login(returnTo, { switchAccount: auth.isAuthenticated });
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        {auth.isAuthenticated
          ? 'Clinical feedback requires a clinician account. Sign in with an authorized account to continue.'
          : 'Sign in with a clinician account to review this assessment and provide clinical feedback.'}
      </p>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Sign-in could not be started. Please try again.
        </p>
      )}
      <Button
        variant="outline"
        disabled={pending || auth.isLoading}
        onClick={() => void signIn()}
      >
        {pending
          ? 'Redirecting...'
          : auth.isAuthenticated
            ? 'Sign in with another account'
            : 'Sign in'}
      </Button>
    </div>
  );
}
