# Training pipeline step 2B

The complete service flow is:

```text
createRun transaction -> QUEUED frozen snapshot -> DB dispatcher
 -> confirmed persistent AMQP {trainingRunId} -> Pika consumer (prefetch 1)
 -> claim -> frozen dataset -> train(payload) + lease renewal
 -> result callback -> SUCCEEDED / FAILED -> ACK
```

No clinician HTTP creation API, ModelVersion creation/publication, UI or SSE is
introduced. `TrainingService.createRun(input, verifiedClinicianId)` is still the
entry point for a future clinician API. Fixtures activate it only in tests.
Python scoring, formula precision, dataset shape and `train(payload)` are unchanged.

## Durable dispatch without another migration

Existing `TrainingRun.status`, `attemptCount`, `leaseExpiresAt` and the index on
`(status, leaseExpiresAt)` supply the durable work state. No step-2B migration or
outbox table is needed. Keep the three existing migrations, including step 2A.

After the snapshot transaction commits, `createRun` wakes `TrainingDispatcher`.
On startup and every five seconds, the dispatcher scans persisted work:

- Expired RUNNING leases become QUEUED, or FAILED with
  `WORKER_ATTEMPTS_EXHAUSTED` after the configured maximum attempts.
- Due QUEUED runs with snapshots are reserved using a conditional UPDATE of
  `leaseExpiresAt`, then published through the existing confirmed publisher.
- For QUEUED, that timestamp is a dispatch visibility/backoff time (default 30s),
  not a claim. A worker can claim immediately regardless of this reservation.
- A run remains eligible for periodic publication until claimed. A crash between
  commit and wake-up, a crash after reservation, broker outage or lost publisher
  confirm therefore cannot permanently strand it. Concurrent dispatchers race on
  the conditional reservation. Duplicate messages are expected, including while a
  queue is backlogged; run/attempt state makes them safe.

RabbitMQ is optional. With RABBITMQ_ENABLED=false, no dispatch poller or broker
connection starts; runs may be created and stay QUEUED. Enabling messaging later
dispatches them from DB. Broker availability is never awaited by API startup or
`createRun`. Persistent messages use a durable topic exchange and durable queue.
Main routing key is `training.run`. Retry uses `training.retry` and a durable
`<TRAINING_QUEUE>.retry` queue with a fixed 30-second TTL and dead-letter routing
back to the main queue. DB scanning is also the recovery path if a dead-letter
transfer or delivery is lost.

## Claim, leases and callbacks

All routes have prefix `/api/v1` and use TrainingWorkerGuard with a shared private
Bearer TRAINING_WORKER_TOKEN. Missing/blank server token disables access. Dataset,
credentials, raw exceptions and stack traces are never logged by the training
handler; unexpected internal route failures return generic 503.

| Endpoint | Contract |
| --- | --- |
| `POST /internal/training-runs/:id/claim` | Empty JSON `{}` is accepted. Atomically changes QUEUED to RUNNING, increments attemptCount and returns `{id,status,attempt,leaseExpiresAt,leaseSeconds}`. 404 absent, 409 not claimable. |
| `GET /internal/training-runs/:id/dataset` | Unchanged step-1 input JSON directly, for RUNNING frozen runs. 404 absent, 409 otherwise. |
| `POST /internal/training-runs/:id/lease` | `{attempt}` renews only the current RUNNING attempt whose lease is still live. 409 for expired/stale attempts; it cannot resurrect them. |
| `POST /internal/training-runs/:id/result` | Success/failure envelopes below. Updates the active attempt conditionally, or acknowledges a committed terminal attempt without overwriting it. |

Success callback:

```text
{attempt, status: "SUCCEEDED", proposedFormula, report}
```

`proposedFormula` and `report` are exactly the output of step-1 `train(payload)`.
NestJS validates stored precision, IDs, methods, question total, option coverage,
positive normalization denominators and ordered thresholds against the frozen
snapshot. Report model/version/order/count metadata must match. NestJS recomputes
baseline and selected metrics/matrices on the same frozen splits with its scorer,
checks selection semantics, parameter changes, displacement and solver metadata.
No current source model or feedback is consulted. Candidate formula/report remain
on TrainingRun; no ModelVersion is created or confirmed.

Failure callback:

```text
{attempt, status: "FAILED", errorCode: "TRAINING_INPUT_ERROR" | "TRAINING_ERROR" | "RESULT_INVALID"}
```

Both paths set finishedAt and clear the lease. Callback success is 200 with
`{id,status,attempt,alreadyCompleted}`. The first committed terminal result wins.
Reposting a valid callback for the same terminal attempt returns the stored status
and `alreadyCompleted:true`; even an opposite terminal status cannot overwrite it.
A callback from an older attempt gets 409 once a newer attempt owns the run.
Malformed payloads receive generic 400, missing runs 404. System errors receive 503.

The worker retries transient HTTP timeout/408/429/5xx up to three times with
exponential delays 1s, 2s (configurable count, maximum five). Exhaustion NACKs
without immediate requeue, taking the delayed queue path. Claim 404/409 deliveries
are ACKed: absent/terminal/duplicate work can be discarded, and DB scanning will
recover abandoned RUNNING work. A lost claim response may cost a lease/attempt;
there is no unbounded hot loop or ambiguous ownership reuse. Authentication
misconfiguration uses delayed retries, rather than marking a clinical run failed.

The worker renews its lease every leaseSeconds/3 while training. Pika's connection
thread continues `process_data_events`; HTTP and SciPy run in separate executor
threads. Only the owner thread ACKs/NACKs. Delivery tags are never applied to a
replacement channel. After AMQP reconnect, the worker waits for its existing job
before consuming another. Disconnect does not cancel an already claimed CPU job:
it may still save its result over HTTP, and the broker redelivery then deduplicates.
A dead process cannot renew, so DB expiry recovers the run. SIGTERM stops intake;
a forced container kill is safe through unacknowledged delivery and lease expiry.

## Local configuration

All example credentials/tokens are empty placeholders. Generate private values;
never commit actual secrets. API `api/.env` and Compose root `.env` must use the
same worker token. Preserve existing private env files when adding variables.

| API variable | Default / role |
| --- | --- |
| `RABBITMQ_ENABLED` | false; enables connection and durable dispatcher |
| `RABBITMQ_URL` | Private host-side AMQP URL, including vhost |
| `TRAINING_WORKER_TOKEN` | Required for internal access; no default secret |
| `TRAINING_QUEUE` | cdss.training; publisher and worker must agree |
| `TRAINING_DISPATCH_POLL_MS` | 5000 |
| `TRAINING_REDELIVERY_MS` | 30000 |
| `TRAINING_LEASE_SECONDS` | 300; validated range 5..86400 |
| `TRAINING_MAX_ATTEMPTS` | 3; validated range 1..20 |
| `API_HOST` | 127.0.0.1; set 0.0.0.0 when the container worker calls this host API |

Worker additionally uses TRAINING_API_URL (default
`http://127.0.0.1:3001/api/v1`), TRAINING_HTTP_TIMEOUT (10s),
TRAINING_HTTP_RETRIES (3), and existing RABBITMQ_URL/exchange/heartbeat/timeouts.
It refuses missing/blank tokens and URLs with embedded credentials or a missing
`/api/v1` prefix. HTTP redirects are disabled to avoid forwarding the Bearer token.

For host API + Compose worker:

1. Fill root `.env` placeholders: POSTGRES_PASSWORD, RABBITMQ_USER/PASSWORD/VHOST,
   RABBITMQ_WORKER_URL and TRAINING_WORKER_TOKEN. The worker AMQP hostname is
   `rabbitmq`, using the configured service credentials/vhost.
2. Fill API `.env` with the matching token, RABBITMQ_ENABLED=true, host-side AMQP
   URL using localhost, and API_HOST=0.0.0.0. Keep DATABASE_URL pointed at the intended
   database; apply existing migrations/generate the client if step 2A is not deployed.
3. Start API locally (`cd api; npm run start:dev`). Its default bind remains local
   unless API_HOST is explicitly changed.
4. From repo root run `docker compose --profile worker up -d --build rabbitmq worker`.
   Compose passes TRAINING_API_URL defaulting to
   `http://host.docker.internal:3001/api/v1`, and the shared token. `extra_hosts`
   supplies host-gateway mapping for Linux Docker. `localhost` inside the worker
   would point at the worker container, not the host API.

Existing PostgreSQL/RabbitMQ volumes keep their existing credentials; editing env
does not reset accounts in an initialized volume. No volume deletion is needed.
For a worker running directly on the host, use worker/.env with localhost AMQP/API
URLs and run `uv run --locked python -m cdss_worker` from worker/. The offline
`python -m cdss_worker.training fixture.json` remains independent of these settings.

## Verification

```powershell
cd api
npm run typecheck
npm run build
npm test -- --runInBand
npx eslint src/training src/rabbitmq/rabbitmq.service.ts src/main.ts test/training-internal.e2e-spec.ts
npx prettier --check src/training src/rabbitmq/rabbitmq.service.ts src/main.ts test/training-internal.e2e-spec.ts

# Explicit disposable migrated PostgreSQL only; no fallback to application DATABASE_URL.
$env:TRAINING_TEST_DATABASE_URL = '<private-test-postgres-url>'
$env:TRAINING_TEST_AMQP_URL = '<private-test-amqp-url>'
$env:TRAINING_TEST_RABBIT_MANAGEMENT_URL = 'http://127.0.0.1:15679'
npm run test:e2e -- --runInBand training-internal

cd ../worker
uv run --locked pytest
uv run --locked ruff check .
uv run --locked ruff format --check .
```

TRAINING_TEST_AMQP_URL enables the real-broker test; otherwise that test is
explicitly skipped while DB/callback tests still run. With management configured,
it closes the actual Pika connection after claim, then verifies result persistence
and reconnect behavior. An abandoned claim plus expired lease verifies a second
attempt and rejection of its predecessor's late callback. Publisher acceptance
followed by a simulated lost confirm tests uncertain delivery; duplicate callbacks
are sent concurrently. Set TRAINING_TEST_WORKER_IMAGE to a separately built image
to run the worker in Docker and verify host.docker.internal connectivity. This
test alone binds its synthetic-data API to 0.0.0.0 on a random port for the container.

Executed verification used fresh Docker PostgreSQL 17 and RabbitMQ 4.2.1 test
containers, without touching application databases, queues or containers:

- NestJS typecheck/build, 29 unit tests, ESLint and Prettier passed.
- Full backend E2E: 44/44 passed, including all eight training integration tests.
- The training flow passed with a host Python consumer and with a newly built
  Docker worker image. The container successfully reached NestJS through
  host.docker.internal, running the real SciPy core and persisting formula/report.
- Live tests verified duplicate delivery, lost-confirm simulation, initial broker
  unavailability, closing the actual Pika connection after claim, expired-attempt
  recovery, stale callback rejection, and concurrent/idempotent terminal callbacks.
- Worker pytest (62 tests) and Ruff lint/format checks passed; Docker build and Compose config validation
  passed. Test containers were stopped/removed afterward. No step-2B migration was
  created or applied to the application database.

The end-of-day assessments test that failed with the earlier embedded Windows
PostgreSQL runtime in step 2A passed in this Docker PostgreSQL environment. No
assessments runtime code was changed. Fixture metrics verify implementation only,
not clinical performance.
