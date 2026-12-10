import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSidebarMotion } from '@/hooks/use-sidebar-motion';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  clinicianNavigation,
  isNavigationItemActive,
} from '@/config/navigation';

export function AppSidebar() {
  const { pathname } = useLocation();
  const { isMobile, open, toggleSidebar } = useSidebar();
  const ref = useSidebarMotion(open, pathname, isMobile);
  // Mobile navigation uses the bottom bar, never Sidebar's default Sheet.
  if (isMobile) return null;

  return (
    <Sidebar ref={ref} collapsible="icon" aria-label="Clinician sidebar" className="animated-clinician-sidebar overflow-hidden">
      <SidebarHeader className="relative h-16 shrink-0 justify-center border-b px-5">
        <Link
          to="/calculators"
          aria-label="CDSS"
          data-sidebar-brand
          tabIndex={open ? 0 : -1}
          className="w-fit rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
        >
          CDSS
        </Link>
        <Button
          data-sidebar="trigger"
          variant="ghost"
          size="icon"
          className="absolute top-2.5 right-2.5 size-11 bg-sidebar-accent"
          aria-expanded={open}
          aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
          title={open ? 'Collapse sidebar' : 'Expand sidebar'}
          onClick={toggleSidebar}
        >
          <ChevronLeft data-collapse-arrow aria-hidden="true" />
        </Button>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="p-2.5">
          <nav aria-label="Main navigation" className="relative">
            <span data-sidebar-highlight aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-11 rounded-lg bg-primary" />
            <SidebarMenu className="gap-0.5">
              {clinicianNavigation.map((item) => {
                const active = isNavigationItemActive(item, pathname);
                return (
                  <SidebarMenuItem key={item.href}>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Link
                            to={item.href}
                            aria-label={item.label}
                            aria-current={active ? 'page' : undefined}
                            data-sidebar="animated-menu-button"
                            className={cn(
                              'relative z-10 flex h-11 w-full items-center gap-3 overflow-hidden rounded-lg px-[11px] text-sm font-medium whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                              active ? 'text-white' : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground',
                            )}
                          />
                        }
                      >
                        <item.icon className="size-[22px] shrink-0" aria-hidden="true" />
                        <span data-sidebar-label aria-hidden={!open} className="shrink-0">{item.label}</span>
                      </TooltipTrigger>
                      <TooltipContent side="right" hidden={open}>{item.label}</TooltipContent>
                    </Tooltip>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
