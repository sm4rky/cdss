import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from 'react-oidc-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { queryClient } from '@/app/query-client';
import '@/index.css';
import App from '@/App.tsx';
import { authConfig } from '@/config/auth.config.ts';
import type { User } from 'oidc-client-ts';
import { getPostLoginDestination } from '@/lib/auth-callback.ts';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';

function onSigninCallback(user: User | undefined) {
  // Replace the callback URL so Back skips the used sign-in code.
  window.location.replace(
    getPostLoginDestination(user?.state, window.location.origin),
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider {...authConfig} onSigninCallback={onSigninCallback}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <App />
            <Toaster position="bottom-right" closeButton />
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </AuthProvider>
  </StrictMode>,
);
