# Clinician training status stream

`GET /api/v1/training-runs/events` opens an SSE connection. It uses the same Cognito Bearer access token and internal CLINICIAN role checks as the existing training API. Missing/invalid/expired tokens return 401; non-clinicians return 403, before SSE headers are sent. Tokens in query parameters are not supported.

All clinicians currently share access to training runs, so the stream broadcasts status changes for all runs to authenticated clinicians. It contains only run ID and status, with no dataset, assessment answers, report, formula or credentials.

```text
event: ready
data: {}

event: training-run.status-changed
data: {"trainingRunId":"<run UUID>","status":"RUNNING"}

event: heartbeat
data: {}
```

- `ready` is sent on every subscription, after registering for changes. The future frontend should refetch its relevant training list/detail queries on ready to cover changes missed while disconnected.
- `training-run.status-changed` signals cache invalidation. Fetch current data from existing list/detail APIs; do not treat event arrival order as authoritative database order.
- `heartbeat` is sent every 20 seconds. It is transport keepalive, not a training state change.
- Status values are `QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`, `CANCELLED`.

Notifications are emitted after the relevant database write/transaction succeeds: dataset/run creation, successful claim, accepted result callback, successful cancellation and dispatcher lease recovery. Recovery uses conditional `updateManyAndReturn` so only the actual updated rows generate notifications, including when the broker is unavailable. Duplicate/stale callbacks, rejected claims/results, repeated terminal cancellation, failed writes/rollbacks and lease renewal do not emit status changes.

The shared access-token guard exposes the verifier's `exp` as server-side request metadata in milliseconds. The stream additionally requires a valid future expiry and completes when it expires. The future client must reconnect with a current token. There is no server-side token refresh and no per-heartbeat database role query. Authentication/role checks run again on every connection.

Nest's SSE transport provides `text/event-stream`, no-cache/no-store/no-transform headers and `X-Accel-Buffering: no`. Real HTTP tests cover these headers on the project's Fastify adapter. Client disconnect releases subscriptions and timers. `BeforeApplicationShutdown` completes streams before Fastify waits for open connections.

Events use an in-process RxJS Subject for a single backend instance. They are not persisted or replayed. Any transport event IDs supplied by Nest are not durable cursors; `Last-Event-ID` does not request replay. On reconnect, use ready plus normal API reads to synchronize. A crash between database commit and notification can lose a notification; reconnect/refetch recovers persisted state. Multi-instance broadcasting is outside this step.

```powershell
curl.exe -N -H "Authorization: Bearer <ACCESS_TOKEN>" http://127.0.0.1:3001/api/v1/training-runs/events
```

No frontend, Python worker, RabbitMQ message contract, Prisma schema/migration, environment variable or dependency changes are required. The worker still returns results through its existing Internal API. Accepting a model changes model linkage rather than training status and does not emit a status event.

Verification: 51 backend unit tests and 27 Fastify HTTP boundary/SSE tests passed. Coverage includes permissions, ready/heartbeat, expiry, disconnect, shutdown, committed status changes, rollback, duplicate/stale callbacks and conditional recovery. Typecheck and build passed. Lint passed for the changed production files, new tests and updated preview unit test. The two legacy e2e files adjusted for constructor injection still have 34 errors and one warning; the same findings were confirmed against their HEAD versions (require-await and unsafe test mock/response types). Real PostgreSQL/RabbitMQ integration was not run: no disposable `TRAINING_TEST_DATABASE_URL` was configured and Docker was unavailable. Recovery database behavior and the full live worker pipeline remain to be verified there.
