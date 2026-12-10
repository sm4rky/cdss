import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ThemeSwitcher } from '@/components/theme/theme-switcher';
import { useLogin } from '@/hooks/use-login';
import { useLogout } from '@/hooks/use-logout';

export function PublicNavbar({
  isAuthenticated,
}: {
  isAuthenticated: boolean;
}) {
  const location = useLocation();
  const { login } = useLogin();
  const { logout, isSigningOut } = useLogout();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleAuth() {
    setFailed(false);
    try {
      if (isAuthenticated) await logout();
      else {
        setIsSigningIn(true);
        await login(location.pathname + location.search + location.hash);
      }
    } catch {
      setFailed(true);
    } finally {
      setIsSigningIn(false);
    }
  }

  return (
    <header className="sticky top-0 z-20 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-x-4 border-b bg-background px-6">
      <Link
        to="/calculators"
        className="rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
      >
        CDSS
      </Link>
      <div className="flex items-center gap-2">
        <ThemeSwitcher />
        <Button
          variant="outline"
          className="h-11"
          disabled={isSigningIn || isSigningOut}
          onClick={() => {
            void handleAuth();
          }}
        >
          {isAuthenticated ? 'Sign out' : 'Sign in'}
        </Button>
      </div>
      {failed && (
        <p
          role="alert"
          className="w-full pb-2 text-right text-sm text-destructive"
        >
          {isAuthenticated ? 'Sign out failed.' : 'Sign in failed.'} Please try
          again.
        </p>
      )}
    </header>
  );
}
