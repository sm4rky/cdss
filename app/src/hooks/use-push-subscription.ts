import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import {
  usePushConfig,
  useRegisterPushSubscription,
  useUnregisterPushSubscription,
  pushKeys,
} from '@/hooks/use-push';
import { useCurrentUser } from '@/hooks/use-current-user';
import { registerPushSubscriptionSchema } from '@/schemas/push.schema';
import {
  applicationServerKey,
  pushChangedEvent,
  pushOperation,
  pushOwner,
  pushRegistration,
  pushSupportMessage,
  rememberPushOwner,
  removeDevicePush,
} from '@/lib/browser-push';
import { getCalculatorApiError } from '@/lib/calculator-api-error';

export function usePushSubscription(enabled: boolean) {
  const auth = useAuth();
  const currentUser = useCurrentUser(false);
  const subject = auth.user?.profile.sub ?? 'anonymous';
  const identity = useRef(subject);
  useEffect(() => {
    identity.current = subject;
  }, [subject]);
  const client = useQueryClient();
  const config = usePushConfig({ enabled });
  const register = useRegisterPushSubscription();
  const unregister = useUnregisterPushSubscription();
  const [failure, setFailure] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const busy = useRef(false);
  const key = pushKeys.device(subject);
  const device = useQuery({
    queryKey: key,
    enabled: enabled && auth.isAuthenticated && currentUser.isSuccess,
    retry: false,
    queryFn: async () => {
      const unsupported = pushSupportMessage();
      if (unsupported) return { checked: false, message: unsupported };
      const registration =
        await window.navigator.serviceWorker.getRegistration('/');
      if (!registration?.active)
        return {
          checked: false,
          message: 'Reload the installed app to enable notifications.',
        };
      const subscription = await registration.pushManager.getSubscription();
      return {
        checked:
          !!subscription &&
          pushOwner() === subject &&
          window.Notification.permission === 'granted',
        message:
          window.Notification.permission === 'denied'
            ? 'Notifications are blocked in your browser settings.'
            : null,
      };
    },
  });

  useEffect(() => {
    const refresh = () => {
      void client.invalidateQueries({ queryKey: pushKeys.device(subject) });
    };
    window.addEventListener(pushChangedEvent, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(pushChangedEvent, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [client, subject]);

  async function toggle(checked: boolean) {
    if (busy.current || !currentUser.isSuccess || pushSupportMessage()) return;
    const settings = config.data;
    if (checked && !settings?.enabled) return;
    busy.current = true;
    setChanging(true);
    setFailure(null);
    // Request directly from the switch gesture, before awaiting other work (iOS).
    const actor = subject;
    try {
      const permission = checked
        ? window.Notification.requestPermission().catch(
            () => 'denied' as NotificationPermission,
          )
        : null;
      if (checked) {
        await pushOperation(async () => {
          if ((await permission) !== 'granted')
            throw new Error(
              'Allow notifications in your browser to turn them on.',
            );
          if (identity.current !== actor) return;
          const registration = await pushRegistration();
          let subscription = await registration.pushManager.getSubscription();
          const wanted = settings!.publicKey!;
          const previousKey = subscription?.options.applicationServerKey;
          const matches =
            previousKey &&
            Array.from(new Uint8Array(previousKey)).join(',') ===
              Array.from(applicationServerKey(wanted)).join(',');
          if (subscription && (pushOwner() !== actor || !matches)) {
            await subscription.unsubscribe();
            subscription = null;
          }
          subscription ??= await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: applicationServerKey(wanted),
          });
          try {
            await register.mutateAsync(
              registerPushSubscriptionSchema.parse(subscription.toJSON()),
            );
            rememberPushOwner(actor);
          } catch (error) {
            await subscription.unsubscribe();
            rememberPushOwner(null);
            throw error;
          }
        });
      } else await removeDevicePush(unregister.mutateAsync);
    } catch (error) {
      if (identity.current === actor)
        setFailure(
          error instanceof Error && !('isAxiosError' in error)
            ? error.message
            : getCalculatorApiError(error).messages.join(' '),
        );
    } finally {
      busy.current = false;
      setChanging(false);
      await client.invalidateQueries({ queryKey: pushKeys.device(actor) });
    }
  }

  const message =
    failure ??
    (config.error
      ? 'Could not load push settings.'
      : config.data && !config.data.enabled
        ? 'Push notifications are currently unavailable.'
        : device.error
          ? 'Could not read this device’s settings.'
          : device.data?.message);
  return {
    checked: device.data?.checked ?? false,
    disabled:
      changing ||
      config.isPending ||
      device.isPending ||
      (!device.data?.checked &&
        (config.isPending ||
          !!device.data?.message ||
          !!device.error ||
          !config.data?.enabled)),
    changing,
    message,
    toggle,
  };
}
