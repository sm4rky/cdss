import { Outlet } from 'react-router-dom';
import type { CSSProperties } from 'react';
import type { ApplicationRouteContext } from '@/types/auth.ts';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/navigation/app-sidebar';
import { ClinicianHeader } from '@/components/navigation/clinician-header';
import { MobileBottomNavigation } from '@/components/navigation/mobile-bottom-navigation';

export function ClinicianLayout({
  context,
}: {
  context: ApplicationRouteContext;
}) {
  if (!context.user) return null;
  return (
    <SidebarProvider data-layout="clinician" style={{ '--sidebar-width-icon': '4rem' } as CSSProperties}>
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <ClinicianHeader user={context.user} />
        <main id="main-content" className="flex min-w-0 flex-1 flex-col">
          <Outlet context={context} />
        </main>
      </div>
      <MobileBottomNavigation />
    </SidebarProvider>
  );
}
