import { Link, useLocation } from 'react-router-dom';
import {
  clinicianNavigation,
  isNavigationItemActive,
} from '@/config/navigation';
import { cn } from '@/lib/utils';

export function MobileBottomNavigation() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-background pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden"
    >
      {clinicianNavigation.map((item) => {
        const active = isNavigationItemActive(item, pathname);
        return (
          <Link
            key={item.href}
            to={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
              active && 'bg-primary/10 text-primary',
            )}
          >
            <item.icon className="size-5" aria-hidden="true" />
            <span>{item.mobileLabel}</span>
          </Link>
        );
      })}
    </nav>
  );
}
