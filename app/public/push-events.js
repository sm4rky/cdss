/* global self */
function localPushUrl(value) {
  try {
    const url = new URL(
      typeof value === 'string' ? value : '/',
      self.location.origin,
    );
    return url.origin === self.location.origin
      ? url.href
      : self.location.origin + '/';
  } catch {
    return self.location.origin + '/';
  }
}

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    /* Always show a visible fallback notification. */
  }
  if (!message || typeof message !== 'object') message = {};
  const title =
    typeof message.title === 'string' && message.title ? message.title : 'CDSS';
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body:
          typeof message.body === 'string'
            ? message.body
            : 'You have a new notification.',
        icon: '/pwa-192x192.png',
        tag:
          typeof message.notificationId === 'string'
            ? message.notificationId
            : undefined,
        data: { url: localPushUrl(message.url) },
      });
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      windows.forEach((client) =>
        client.postMessage({ type: 'notification-received' }),
      );
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = localPushUrl(event.notification.data?.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const client = windows.find(
        (window) => new URL(window.url).origin === self.location.origin,
      );
      if (client) {
        try {
          await client.navigate(url);
          await client.focus();
          return;
        } catch {
          /* Open a fresh window if navigation failed. */
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
