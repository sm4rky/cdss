import { useOutletContext } from 'react-router-dom';
import { PublicLayout } from '@/layouts/public-layout';
import { ClinicianLayout } from '@/layouts/clinician-layout';
import type { ApplicationRouteContext } from '@/types/auth';

export function RoleBasedLayout() {
  const context = useOutletContext<ApplicationRouteContext>();
  return context.user?.role === 'CLINICIAN' ? (
    <ClinicianLayout context={context} />
  ) : (
    <PublicLayout context={context} />
  );
}
