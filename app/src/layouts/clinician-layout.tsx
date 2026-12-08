import { Outlet } from 'react-router-dom';
import type { ApplicationRouteContext } from '@/types/auth.ts';

export function ClinicianLayout({
  context,
}: {
  context: ApplicationRouteContext;
}) {
  return <Outlet context={context} />;
}
