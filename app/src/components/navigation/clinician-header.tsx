import { Bell, LogOut, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ThemeSwitcher } from '@/components/theme/theme-switcher';
import {
  clinicianNavigation,
  isNavigationItemActive,
} from '@/config/navigation';
import { useLogout } from '@/hooks/use-logout';
import type { AppUser } from '@/types/auth';

export function ClinicianHeader({ user }: { user: AppUser }) {
  const { pathname } = useLocation();
  const section = clinicianNavigation.find((item) =>
    isNavigationItemActive(item, pathname),
  );
  const { logout, isSigningOut, error } = useLogout();
  const signOut = () => {
    void logout().catch(() => {});
  };

  return (
    <header className="sticky top-0 z-20 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-x-2 border-b bg-background px-4 sm:px-6">
      <Link
        to="/calculators"
        className="rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring md:hidden"
      >
        CDSS
      </Link>
      <div className="hidden min-w-0 items-center gap-3 md:flex">
        <span className="truncate text-sm font-medium">
          {section?.label ?? 'CDSS'}
        </span>
      </div>
      <div className="flex items-center gap-1 sm:gap-2">
        <ThemeSwitcher />
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          disabled
          aria-label="Notifications (coming soon)"
          title="Notifications coming soon"
        >
          <Bell aria-hidden="true" />
        </Button>
        <div>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label="Account menu"
                />
              }
            >
              <UserRound aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-56 max-w-[calc(100vw-2rem)]"
            >
              <DropdownMenuGroup>
                <DropdownMenuLabel className="py-2">
                  <span className="block truncate text-sm text-foreground">
                    {user.name?.trim() || 'Clinician'}
                  </span>
                  <span className="block text-xs">{user.role}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="min-h-11"
                  disabled={isSigningOut}
                  onClick={signOut}
                >
                  <LogOut aria-hidden="true" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="w-full pb-2 text-right text-sm text-destructive"
        >
          Sign out failed. Please try again.
        </p>
      )}
    </header>
  );
}
