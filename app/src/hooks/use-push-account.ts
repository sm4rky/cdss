import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { clearForeignPush } from '@/lib/browser-push';
import { notificationKeys } from '@/hooks/use-notifications';

export function usePushAccount(subject: string | null | undefined) {
  const client = useQueryClient();
  useEffect(() => {
    if (subject === undefined) return;
    void clearForeignPush(subject).catch(() => {});
  }, [subject]);
  useEffect(() => {
    if (!('serviceWorker' in window.navigator) || !subject) return;
    const receive = (event: MessageEvent) => {
      if (event.data?.type === 'notification-received')
        void client.invalidateQueries({
          queryKey: notificationKeys.lists(subject),
        });
    };
    window.navigator.serviceWorker.addEventListener('message', receive);
    return () =>
      window.navigator.serviceWorker.removeEventListener('message', receive);
  }, [client, subject]);
}
