# Push and notifications data layer

The clinician header opens a compact notifications popover. The existing HTTP
hooks remain separate from browser push registration and display.

## API functions

Use the existing Axios client and its `/api/v1` prefix. Each function accepts a
Cognito access token and an optional final `AbortSignal` argument.

| Import | Function | HTTP operation |
| --- | --- | --- |
| `@/api/push.api` | `getPushConfig(token, signal?)` | GET `/push/config` |
| `@/api/push.api` | `registerPushSubscription(token, body, signal?)` | POST `/push/subscriptions` |
| `@/api/push.api` | `unregisterPushSubscription(token, { endpoint }, signal?)` | DELETE `/push/subscriptions`, with a JSON body |
| `@/api/notifications.api` | `getNotifications(token, query?, signal?)` | GET `/notifications` |
| `@/api/notifications.api` | `markNotificationRead(token, id, signal?)` | POST `/notifications/:id/read` |

Register returns `{ id, createdAt }`; unregister resolves to void on HTTP 204.
The enabled push config contains `publicKey`. Disabled config is valid data:
`{ enabled: false, publicKey: null }`. No private VAPID key is needed by frontend.
Schemas validate wire shapes; supported providers and cryptographic key validity
remain backend checks. Backend errors pass through the existing Axios convention.

List uses `{ page, pageSize }`, defaulting to 1 and 10 with a maximum pageSize of
100. The backend fixes ordering to newest first with stable ID ties; it does not
accept sort or unread filter parameters. Its envelope is
`{ items, total, page, pageSize, totalPages }`, including totalPages 0 for an empty
list. Each item contains `id`, `type`, `title`, `body`, `data`, `readAt`, `createdAt`.
`data` is JSON and can be null; timestamps remain strings. `readAt: null` means
unread. Repeated mark-read responses retain the server's first read timestamp.

## Schemas and types

`@/schemas/push.schema` exports the push config, endpoint, registration request
and response schemas, plus `PushConfig`, `PushEndpointRequest`,
`RegisterPushSubscriptionRequest` and `RegisteredPushSubscription` types.
Registration accepts the browser `PushSubscription.toJSON()` shape, including
optional/null `expirationTime`; unknown fields are rejected.

`@/schemas/notifications.schema` exports `notificationSchema`, `readNotificationSchema`,
`notificationsQuerySchema`, `notificationsPageSchema`, and inferred
`AppNotification`, `NotificationsQuery`, `NotificationsPage` types.
It reuses the shared pagination schemas.

## TanStack Query hooks

Push hooks and `pushKeys` are exported from `@/hooks/use-push`.
Inbox hooks and `notificationKeys` are exported from `@/hooks/use-notifications`:

| Hook | Purpose |
| --- | --- |
| `usePushConfig({ enabled? }?)` | Read the VAPID public config |
| `useRegisterPushSubscription()` | Register an already-created browser subscription |
| `useUnregisterPushSubscription()` | Remove the current user's backend subscription |
| `useNotifications(query?, { enabled? }?)` | Read one inbox page |
| `useNotificationFeed(enabled)` | Read successive pages of 10 on scroll |
| `useMarkNotificationRead()` | Mark a notification read by ID |

Reads and mutations require an authenticated, successfully resolved application
user. Both PUBLIC and CLINICIAN accounts are supported. Query keys use Cognito
subject and normalized pagination; tokens and subscription secrets are not keys.
Read hooks forward cancellation signals. Mutations do not retry automatically.
Mark-read optimistically updates the matching item in paginated and infinite
caches, rolls back that item on failure, and invalidates the initiating account's inbox pages, including when the
account changes while the request is pending. Subscription mutations do not
invalidate inbox or config, since neither resource changes as a result.

```tsx
import {
  useNotifications,
  useMarkNotificationRead,
} from '@/hooks/use-notifications';
import {
  usePushConfig,
  useRegisterPushSubscription,
} from '@/hooks/use-push';
import { registerPushSubscriptionSchema } from '@/schemas/push.schema';

const inbox = useNotifications({ page: 1, pageSize: 10 });
const markRead = useMarkNotificationRead();
const config = usePushConfig();
const register = useRegisterPushSubscription();

// In a user action handler:
await markRead.mutateAsync(notificationId);

// After the browser permission/PushManager flow creates a subscription:
if (config.data?.enabled) {
  const request = registerPushSubscriptionSchema.parse(browserSubscription.toJSON());
  await register.mutateAsync(request);
}
```

## Browser integration

`NotificationsPopover` uses the shared Switch and `NotificationList` for skeletons,
read/unread styling and scroll pagination. Clicking an unread item marks it read;
a successful response opens its local `data.url` when present.

`usePushSubscription` requests permission only on an explicit switch gesture,
creates the native subscription and registers it through the API. Turning it off
removes both native and backend subscriptions. `useLogout` performs the same
cleanup before removing the access token. Operations are serialized to keep a
late registration from undoing sign-out. `usePushAccount`, mounted in the app
layout, clears foreign native subscriptions on account changes and refreshes the
inbox when the service worker receives a push. Local storage holds only the owner
subject, never tokens or subscription keys.

`public/push-events.js` is imported by the generated Workbox service worker. It
displays push notifications and focuses or opens a same-origin destination on
click. Production needs HTTPS, an active service worker, enabled backend VAPID
configuration and browser permission. On iOS, install the app on the home screen
before enabling push. Development without a registered service worker leaves the
switch disabled; use the production build/preview to test browser delivery.
