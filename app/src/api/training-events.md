# Clinician training SSE

Training list and Details call `useTrainingEvents()` once per active page. Invalid list filters or an invalid/unavailable detail disable the subscription. Filtering, pagination, selected tabs and run-status updates do not create another connection. Leaving the page, signing out, changing accounts/tokens or losing clinician access aborts the old subscription. React StrictMode cleanup leaves at most one active connection.

## Transport

`streamTrainingEvents` in `@/api/training-events.api` uses `@microsoft/fetch-event-source` (2.0.1) with the shared Axios client's base URL and `/training-runs/events`. It sends the Cognito access token in the Authorization header, never in the URL. Streaming uses Fetch with omitted cookies, no-store caching, rejected redirects and AbortSignal; existing list/detail calls still use the shared Axios client.

The client validates `training-run.status-changed` data using `trainingStatusChangedSchema` and existing run-status enums. Unknown events, heartbeat and malformed payloads are ignored. `ready` is handled on every initial connection/reconnect. The stream remains open for terminal runs because it also carries changes to other runs on the list.

Transient network errors, HTTP 429/5xx and clean EOF reconnect with backoff from one to thirty seconds. A valid ready resets backoff. Hidden documents release the connection through the library's visibility handling; returning opens it again and synchronizes through ready. There is no API polling or replay assumption.

HTTP 401 stops transport retry and allows one `signinSilent()` attempt when the existing account has a refresh token. AuthProvider publishes the renewed user/token and the effect connects with the new token. A failed renewal or repeated 401 before a successful ready does not loop. HTTP 403/other non-retryable 4xx and unexpected content types stop the connection. These failures do not add toasts or change existing page layouts/auth flows.

## Query synchronization

- On ready: invalidate the initiating subject's training lists and detail caches.
- On status change: invalidate that subject's training lists and the specified run detail.
- Existing active reads are cancelled before invalidation so a GET begun before an event cannot leave stale state, including the initial pending GET. AbortSignal reaches the existing API functions.
- Only active queries refetch. Inactive matching entries become stale for their next read.
- Event status is an invalidation hint; it never overwrites cached status/report. GET responses remain authoritative even for delayed or out-of-order events.
- Preview, calculator/model/questionnaire queries and other accounts' caches are unaffected.

## Files

`training-events.api.ts` owns transport, framing through the library and response/retry policy. `use-training-events.ts` owns authenticated lifecycle and cache synchronization. The existing training schema defines the event payload; `trainingKeys.details(subject)` supplies the detail-cache prefix. The two training pages only mount the hook. No backend/worker changes were made.

## Verification

Typecheck, lint and production build passed; Vite retains its large-bundle warning. The full frontend suite passed 309 tests. New API/hook tests cover wire parsing, headers/base URL, ignored messages, 401/403, non-stream responses, reconnect/backoff, visibility, initial-read synchronization, account-scoped invalidation, query changes without duplicate connections, StrictMode, token/account changes, logout, silent-renew success/failure and cleanup during renewal. Tests use controlled stream responses and existing query/API fixtures. A real backend/pipeline connection was not verified: localhost:3001 was unreachable during this task.
