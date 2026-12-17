import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from 'react-oidc-context';
import { Bell } from 'lucide-react';
import {
  useNotificationFeed,
  useMarkNotificationRead,
} from '@/hooks/use-notifications';
import { usePushSubscription } from '@/hooks/use-push-subscription';
import { notificationPath } from '@/lib/browser-push';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import type { AppNotification } from '@/schemas/notifications.schema';
import { NotificationList } from '@/components/notifications/notification-list';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';

export function NotificationsPopover() {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const feed = useNotificationFeed(open);
  const markRead = useMarkNotificationRead();
  const push = usePushSubscription(open);
  const navigate = useNavigate();
  const auth = useAuth();
  const subject = auth.user?.profile.sub;
  const currentSubject = useRef(subject);
  const pending = useRef(new Set<string>());
  // The initiating account is checked again before navigation after an async read.
  useEffect(() => {
    currentSubject.current = subject;
  }, [subject]);
  const { hasNextPage, isFetching, fetchNextPage } = feed;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetching)
      void fetchNextPage({ cancelRefetch: false });
  }, [hasNextPage, isFetching, fetchNextPage]);
  const items = [
    ...new Map(
      (feed.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [
        item.id,
        item,
      ]),
    ).values(),
  ];

  async function select(item: AppNotification) {
    if (pending.current.has(item.id)) return;
    pending.current.add(item.id);
    setFailure(null);
    const actor = subject;
    try {
      if (!item.readAt) await markRead.mutateAsync(item.id);
      if (currentSubject.current !== actor) return;
      const path = notificationPath(item.data);
      if (path) {
        setOpen(false);
        navigate(path);
      }
    } catch (error) {
      setFailure(getCalculatorApiError(error).messages.join(' '));
    } finally {
      pending.current.delete(item.id);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label="Notifications"
          />
        }
      >
        <Bell className="size-5" strokeWidth={1.5} aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 overflow-hidden border-0 p-0">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <PopoverTitle className="text-sm font-semibold">
            Notifications
          </PopoverTitle>
          <Switch
            id="device-notifications"
            aria-label="Push notifications"
            checked={push.checked}
            disabled={push.disabled}
            onCheckedChange={(checked) => void push.toggle(checked)}
          />
        </div>
        {failure && (
          <p role="alert" className="px-4 py-3 text-sm text-destructive">
            {failure}
          </p>
        )}
        <NotificationList
          items={items}
          loading={feed.isPending}
          failed={feed.isError && !feed.data}
          loadingMore={feed.isFetchingNextPage}
          moreFailed={feed.isFetchNextPageError}
          hasMore={!!feed.hasNextPage}
          loadMore={loadMore}
          retry={() => void feed.refetch()}
          onRead={(item) => void select(item)}
        />
      </PopoverContent>
    </Popover>
  );
}
