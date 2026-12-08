import { Navigate, Outlet, useOutletContext } from 'react-router-dom';
import type { ApplicationRouteContext } from '@/types/auth.ts';
import { ForbiddenPage } from '@/pages/forbidden-page.tsx';

export function RequireClinician() {
  // ApplicationLayout resolves authentication and application user loading before rendering us.
  const context = useOutletContext<ApplicationRouteContext>();
  if (!context.isAuthenticated) return <Navigate to="/calculators" replace />;
  if (context.user?.role !== 'CLINICIAN') return <ForbiddenPage />;
  return <Outlet context={context} />;
}
