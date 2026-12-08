import { Outlet } from 'react-router-dom';
import type { ApplicationRouteContext } from '@/types/auth.ts';
import { PublicNavbar } from '@/components/navigation/public-navbar';

export function PublicLayout({
  context,
}: {
  context: ApplicationRouteContext;
}) {
  return (
    <div
      className="flex min-h-svh flex-col bg-background text-foreground"
      data-layout="public"
    >
      <PublicNavbar isAuthenticated={context.isAuthenticated} />
      <main id="main-content" className="flex min-w-0 flex-1 flex-col">
        <Outlet context={context} />
      </main>
    </div>
  );
}
