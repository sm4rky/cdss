import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AuthProvider } from 'react-oidc-context';
import './index.css'
import App from './App.tsx'
import { authConfig } from './config/auth.config.ts';
import type { User } from 'oidc-client-ts';

function onSigninCallback(user: User | undefined) {
  // Read the data that useLogin passed to signinRedirect().
  // Example: { returnTo: '/assessments/123#feedback' }.
  // This can be undefined if no state was passed.
  const state = user?.state;
  const returnTo =
    typeof state === 'object' && state !== null && 'returnTo' in state
      ? state.returnTo
      : undefined;

  const { origin } = window.location;
  let destination = new URL('/', origin);

  if (typeof returnTo === 'string' && returnTo.startsWith('/')) {
    try {
      const target = new URL(returnTo, origin);

      // Stay on this site and avoid returning to the callback page.
      if (target.origin === origin && target.pathname !== '/auth/callback') {
        destination = target;
      }
    } catch {
      // Use the home page if the saved path is invalid.
    }
  }

  // Replace the callback URL so Back skips the used sign-in code.
  window.location.replace(destination.href);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider {...authConfig} onSigninCallback={onSigninCallback}>
      <App />
    </AuthProvider>
  </StrictMode>,
)
