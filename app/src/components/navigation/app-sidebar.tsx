import { Link, useLocation } from 'react-router-dom';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  clinicianNavigation,
  isNavigationItemActive,
} from '@/config/navigation';
import type { AppUser } from '@/types/auth';

export function AppSidebar({ user }: { user: AppUser }) {
  const { pathname } = useLocation();
  const { isMobile } = useSidebar();
  // Mobile navigation uses the bottom bar, never Sidebar's default Sheet.
  if (isMobile) return null;

  return (
    <Sidebar collapsible="icon" aria-label="Clinician sidebar">
      <SidebarHeader className="h-16 justify-center border-b px-4 group-data-[collapsible=icon]:px-0">
        <Link
          to="/calculators"
          aria-label="CDSS"
          className="rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring group-data-[collapsible=icon]:text-center group-data-[collapsible=icon]:text-xs"
        >
          CDSS
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <nav aria-label="Main navigation">
            <SidebarMenu>
              {clinicianNavigation.map((item) => {
                const active = isNavigationItemActive(item, pathname);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={
                        <Link
                          to={item.href}
                          aria-current={active ? 'page' : undefined}
                        />
                      }
                      isActive={active}
                      tooltip={item.label}
                      className="h-11 data-active:bg-primary/10 data-active:text-primary"
                    >
                      <item.icon aria-hidden="true" />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t p-4 group-data-[collapsible=icon]:p-2">
        <div className="min-w-0 group-data-[collapsible=icon]:sr-only">
          <p
            className="truncate text-sm font-medium"
            title={user.name ?? undefined}
          >
            {user.name?.trim() || 'Clinician'}
          </p>
          <p className="text-xs text-muted-foreground">{user.role}</p>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
