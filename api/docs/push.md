# Web Push backend

This module provides authenticated device registration and a shared, durable
notification sender and an authenticated notification inbox API. Training terminal
transitions use it. Browser/service worker integration is a separate step.

## Configuration

Push is optional and disabled by default. Existing APIs start without VAPID keys.
Set these variables in `api/.env` when ready to send:

```dotenv
PUSH_ENABLED=true
VAPID_SUBJECT=mailto:admin@example.com
VAPID_PUBLIC_KEY=<public key>
VAPID_PRIVATE_KEY=<private key>
PUSH_DISPATCH_POLL_MS=5000
PUSH_MAX_ATTEMPTS=3
```

Generate a key pair once per environment, from `api/`:

```powershell
npx web-push generate-vapid-keys --json
```

Keep the private key on the backend. Keep the pair stable: changing it requires
clients to renew their browser subscriptions. Enabled push requires a valid,
matching P-256 key pair and a `mailto:` or HTTPS VAPID subject; invalid configuration
fails startup without logging the credentials.

Apply migration `20261217000000_push_delivery_retry` before enabling dispatch:

```powershell
npx prisma migrate deploy --config prisma7.config.ts
```

It adds `PushDelivery.nextAttemptAt` and an index for due deliveries. No existing
notifications or subscriptions are rewritten.

## HTTP API

All routes use the existing Cognito Bearer access token guard, require a stored
internal user, and return `Cache-Control: no-store`. PUBLIC and CLINICIAN users
can manage their own subscriptions. No caller-supplied user ID is accepted.

| Method | Endpoint | Result |
| --- | --- | --- |
| GET | `/api/v1/push/config` | 200 `{ "enabled": true, "publicKey": "..." }` |
| POST | `/api/v1/push/subscriptions` | 200 `{ "id": "uuid", "createdAt": "timestamp" }` |
| DELETE | `/api/v1/push/subscriptions` | 204, including repeated removal |

When disabled, config returns `{ "enabled": false, "publicKey": null }`,
registration returns 503, and removal remains available. Missing/invalid tokens
return 401; an authenticated subject without an internal account returns 404.

Register using the browser's `PushSubscription.toJSON()` shape:

```json
{
  "endpoint": "https://fcm.googleapis.com/fcm/send/<browser-generated-token>",
  "expirationTime": null,
  "keys": {
    "p256dh": "<uncompressed P-256 public key, base64url>",
    "auth": "<16-byte authentication secret, base64url>"
  }
}
```

`expirationTime` is optional and not persisted; the provider is authoritative
about expiration. Invalid keys, unsupported endpoints and unknown fields return
400. Endpoints must be canonical HTTPS URLs without credentials, fragments or
custom ports. Supported hosts are Google's `fcm.googleapis.com`, Apple's
`web.push.apple.com`, Mozilla's `*.push.services.mozilla.com`, and Microsoft's
`*.notify.windows.com`. Arbitrary caller-controlled URLs are never fetched;
new providers must be explicitly supported in `push-validation.ts`.

Re-registering the same endpoint for the same owner updates its keys and returns
the same ID, including concurrent registration. Registering an endpoint belonging
to another user returns 409 and does not change its owner or keys.

Unregister sends this DELETE body:

```json
{ "endpoint": "https://fcm.googleapis.com/fcm/send/<browser-generated-token>" }
```

Removal is scoped to the authenticated owner; it does not reveal whether another
user owns the endpoint. The browser must also call `subscription.unsubscribe()`.
On sign-out/account switching, remove the backend subscription while the old
token is still available and unsubscribe the browser before registering the new
account. A push already in flight or accepted by the provider cannot be recalled.

## Notification inbox API

Both endpoints use the Cognito Bearer access token, resolve the internal user,
and return `Cache-Control: no-store`. PUBLIC and CLINICIAN users can access only
their own notifications, independently of whether Web Push is enabled.

| Method | Endpoint | Result |
| --- | --- | --- |
| GET | `/api/v1/notifications?page=1&pageSize=10` | 200 paginated notifications |
| POST | `/api/v1/notifications/:id/read` | 200 notification with `readAt` populated |

List follows the existing pagination contract: page defaults to 1, pageSize
defaults to 10 and is limited to 100. Results are ordered by `createdAt` descending,
then ID ascending for stable ties. Unknown query parameters are rejected.
Count and items are read in the same RepeatableRead transaction.

```json
{
  "items": [{
    "id": "<notification UUID>",
    "type": "TRAINING_SUCCEEDED",
    "title": "Training completed",
    "body": "Your training results are ready.",
    "data": { "url": "/training/<run UUID>" },
    "readAt": null,
    "createdAt": "2026-12-17T12:00:00.000Z"
  }],
  "total": 1,
  "page": 1,
  "pageSize": 10,
  "totalPages": 1
}
```

An empty result has items `[]`, total `0`, and totalPages `0`. Pages beyond the
last page return items `[]` while preserving the actual totals. Responses include
only `id`, `type`, `title`, `body`, `data`, `readAt` and `createdAt`; data can be null.
No user IDs, subscriptions or delivery records are exposed.

Mark-read takes no request body. `readAt = null` means unread; the first successful
mark sets it to the server time. Repeated and concurrent marks return the original
timestamp without overwriting it. Missing and other users' notification IDs both
return the same 404. Invalid UUIDs return 400. Missing/invalid tokens return 401,
and an authenticated subject without an internal user returns 404.

This does not change PushDelivery status: readAt tracks the user's read action,
while SENT only records provider acceptance. No notification delete API is exposed.

## Internal use by future features

Import `PushModule` and inject `NotificationsService`:

```typescript
await notifications.create({
  userId: recipientInternalId,
  type: 'UPDATE_AVAILABLE',
  title: 'CDSS update',
  body: 'An update is available.',
  url: '/calculators',
}, tx);
```

The optional `tx` is the caller's Prisma transaction. Notification creation and
its delivery rows commit or roll back with domain changes. Without `tx`, the
service creates its own transaction. No network I/O occurs before commit.
Only local application paths are accepted, and payloads contain the notification
ID, title, body and URL. Keep notification text suitable for a device lock screen;
reports and assessment details remain behind the authenticated application APIs.

Delivery targets are the recipient's devices registered when the notification
is created. Users without devices still retain their in-app notification.
Creation is not an event deduplication API: the future domain integration must
create one notification for each committed transition, including callback retries.
There is no public endpoint for sending notifications to other users.

## Training integration

New transitions to SUCCEEDED and FAILED notify the run's `requestedById`:

| Type | Title | URL |
| --- | --- | --- |
| `TRAINING_SUCCEEDED` | Training completed | `/training/:id` |
| `TRAINING_FAILED` | Training failed | `/training/:id` |

Both the worker result callback and exhausted-attempt recovery create the
notification and its deliveries inside the transaction updating the run. Only
the conditional update winner enqueues a notification. Repeated callbacks and
concurrent recovery do not create duplicates; failed enqueue rolls back the
status/report changes too. SSE status events are emitted after commit.

Cancelled runs, intermediate retries, stale/invalid callbacks, and replayed
callbacks for runs completed before this integration do not create notifications.
Bodies contain generic text and the run link, without reports, errors or patient
data. Provider delivery is asynchronous: its failure does not undo completion of
the training run. Notifications are retained even when push is disabled or the
requester has no registered devices.

## Delivery behavior

- A DB poller claims due PENDING deliveries atomically using `FOR UPDATE SKIP LOCKED`.
  Claiming increments `attemptCount` and reserves `nextAttemptAt` for 60 seconds.
  Concurrent backend instances cannot claim the same active reservation.
- Sends use Web Push with VAPID and `aes128gcm`, a 10-second socket timeout,
  normal urgency, and a 24-hour provider TTL. SENT means provider acceptance,
  not display/read confirmation from a device.
- Network errors, 408, 429 and 5xx retry with persisted exponential backoff starting
  at 30 seconds; `Retry-After` is honored. After the configured attempt limit,
  the delivery is FAILED. Other 4xx errors fail without retry.
- Crashed reservations become due again. An abandoned final attempt becomes
  FAILED. Result writes are fenced by attempt number, so late results cannot
  overwrite a newer attempt.
- Provider 404/410 removes the expired subscription only if its keys still match
  the attempted send. As defined by the existing FK, removing a subscription also
  deletes its delivery rows; the Notification remains. Key rotations are preserved.
- Push is at-least-once: a process crash after provider acceptance and before DB
  acknowledgement can produce a duplicate. A future service worker should use
  `notificationId` as the notification tag.
- Disabling push pauses dispatch; it does not erase queued notifications.
  Provider error bodies, subscription endpoints, keys and payloads are not logged.

## Verification

Unit tests cover configuration, P-256/base64url validation, endpoint restrictions
and local notification URLs. Transport tests mock the ESM Web Push library.
The PostgreSQL tests require an explicitly disposable, migrated database:

```powershell
$env:PUSH_TEST_DATABASE_URL = '<disposable PostgreSQL URL>'
npm run test:e2e -- --runInBand push.e2e push-transport.e2e
npm run test:e2e -- --runInBand notifications.e2e
```

They mock the push provider while exercising the real controllers, guards,
Prisma writes, concurrent registration/claims, rollback, retries and expiration.
Real device delivery requires the future frontend permission/subscription flow
and a service worker with push and notification-click handlers.
