import { Outlet } from 'react-router-dom';
import type { ApplicationRouteContext } from '@/types/auth.ts';

export function PublicLayout({
  context,
}: {
  context: ApplicationRouteContext;
}) {
  return <Outlet context={context} />;
}
