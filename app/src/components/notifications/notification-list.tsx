import { useEffect, useRef } from 'react';
import type { AppNotification } from '@/schemas/notifications.schema';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const timestamp = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
function LoadingRows({ count = 3 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading notifications">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="space-y-2 px-4 py-4"
          aria-hidden
        >
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

export function NotificationList({
  items,
  loading,
  failed,
  loadingMore,
  moreFailed,
  hasMore,
  loadMore,
  retry,
  onRead,
}: {
  items: AppNotification[];
  loading: boolean;
  failed: boolean;
  loadingMore: boolean;
  moreFailed: boolean;
  hasMore: boolean;
  loadMore: () => void;
  retry: () => void;
  onRead: (notification: AppNotification) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      !hasMore ||
      loadingMore ||
      moreFailed ||
      !sentinel.current ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root: viewport.current, rootMargin: '80px' },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, moreFailed, loadMore]);

  return (
    <div
      ref={viewport}
      role="region"
      aria-label="Notification list"
      tabIndex={0}
      className="max-h-[min(28rem,calc(100dvh-14rem))] min-h-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-ring"
      onScroll={(event) => {
        const el = event.currentTarget;
        if (
          hasMore &&
          !loadingMore &&
          !moreFailed &&
          el.scrollHeight - el.scrollTop - el.clientHeight < 80
        )
          loadMore();
      }}
    >
      {loading ? (
        <LoadingRows />
      ) : failed ? (
        <div role="alert" className="space-y-3 px-4 py-6 text-sm">
          <p>Could not load notifications.</p>
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : !items.length ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">
          No notifications yet
        </p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onRead(item)}
                className={`flex min-h-24 w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${item.readAt ? 'bg-muted/50 text-muted-foreground' : 'bg-background text-foreground'}`}
              >
                <span
                  className={`mt-2 size-1.5 shrink-0 rounded-full ${item.readAt ? 'bg-transparent' : 'bg-primary'}`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="sr-only">
                    {item.readAt ? 'Read' : 'Unread'}.{' '}
                  </span>
                  <span
                    className={`block text-sm leading-5 ${item.readAt ? 'font-normal' : 'font-medium'}`}
                  >
                    {item.title}
                  </span>
                  <span className="line-clamp-2 block text-sm leading-5 text-muted-foreground">
                    {item.body}
                  </span>
                  <time
                    dateTime={item.createdAt}
                    className="block text-xs text-muted-foreground"
                  >
                    {timestamp.format(new Date(item.createdAt))}
                  </time>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {loadingMore && <LoadingRows count={2} />}
      {hasMore && !loadingMore && (
        <div ref={sentinel} className="px-4 py-3 text-center">
          {moreFailed && (
            <p role="alert" className="mb-2 text-sm text-destructive">
              Could not load more notifications.
            </p>
          )}
          <Button variant="ghost" onClick={loadMore}>
            {moreFailed ? 'Try again' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  );
}
