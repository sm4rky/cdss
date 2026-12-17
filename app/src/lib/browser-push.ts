import type { PushEndpointRequest } from '@/schemas/push.schema';

const ownerKey = 'cdss.push.owner';
export const pushChangedEvent = 'cdss:push-changed';
let memoryOwner: string | null = null;
let work: Promise<unknown> = Promise.resolve();

export function pushOperation<T>(action: () => Promise<T>): Promise<T> {
  const next = work.catch(() => {}).then(action);
  work = next.catch(() => {});
  return next;
}

export function pushOwner(): string | null {
  try {
    return window.localStorage.getItem(ownerKey);
  } catch {
    return memoryOwner;
  }
}

export function rememberPushOwner(subject: string | null) {
  memoryOwner = subject;
  try {
    if (subject) window.localStorage.setItem(ownerKey, subject);
    else window.localStorage.removeItem(ownerKey);
  } catch {
    /* The in-memory owner still protects this session. */
  }
  window.dispatchEvent(new window.Event(pushChangedEvent));
}

export function pushSupportMessage(): string | null {
  if (!window.isSecureContext) return 'Push notifications require HTTPS.';
  if (
    !('serviceWorker' in window.navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  )
    return 'Push notifications are not supported in this browser.';
  return null;
}

export async function browserSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in window.navigator)) return null;
  const registration =
    await window.navigator.serviceWorker.getRegistration('/');
  return registration?.pushManager
    ? registration.pushManager.getSubscription()
    : null;
}

export async function pushRegistration(): Promise<ServiceWorkerRegistration> {
  const registration =
    await window.navigator.serviceWorker.getRegistration('/');
  if (!registration?.active)
    throw new Error('Reload the installed app to enable notifications.');
  return registration;
}

export function applicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const decoded = window.atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

// Shared with sign-out; serialized with registration to fence late enable requests.
export function removeDevicePush(
  remove: (body: PushEndpointRequest) => Promise<void>,
): Promise<void> {
  return pushOperation(async () => {
    const subscription = await browserSubscription();
    if (!subscription) {
      rememberPushOwner(null);
      return;
    }
    const [backend, browser] = await Promise.allSettled([
      remove({ endpoint: subscription.endpoint }),
      subscription.unsubscribe(),
    ]);
    const removed =
      browser.status === 'fulfilled' &&
      (browser.value || !(await browserSubscription()));
    if (backend.status === 'fulfilled' || removed) rememberPushOwner(null);
    if (backend.status === 'rejected') throw backend.reason;
  });
}

export async function clearForeignPush(subject: string | null) {
  await pushOperation(async () => {
    if (pushOwner() === subject && subject !== null) return;
    const subscription = await browserSubscription();
    if (
      subscription &&
      !(await subscription.unsubscribe()) &&
      (await browserSubscription())
    )
      throw new Error('Could not remove the previous device subscription.');
    rememberPushOwner(null);
  });
}

export function notificationPath(data: unknown): string | null {
  if (
    !data ||
    typeof data !== 'object' ||
    !('url' in data) ||
    typeof data.url !== 'string'
  )
    return null;
  try {
    const url = new URL(data.url, window.location.origin);
    if (
      !data.url.startsWith('/') ||
      data.url.startsWith('//') ||
      url.origin !== window.location.origin
    )
      return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
