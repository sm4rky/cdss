import { Link, Outlet, useOutletContext } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ApplicationRouteContext } from '@/types/auth';

export function FocusedLayout() {
  const context = useOutletContext<ApplicationRouteContext>();
  return (
    <div
      className="flex min-h-svh flex-col bg-background text-foreground"
      data-layout="focused"
    >
      <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b bg-background px-6">
        <span className="text-lg font-semibold tracking-tight">CDSS</span>
        <Button
          nativeButton={false}
          variant="ghost"
          className="h-11"
          render={<Link to="/calculators" />}
        >
          <X aria-hidden="true" /> Exit
        </Button>
      </header>
      <main id="main-content" className="flex min-w-0 flex-1 flex-col p-6">
        <Outlet context={context} />
      </main>
    </div>
  );
}
