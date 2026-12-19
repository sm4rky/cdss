# IBCS database contract

Run commands from `api/` using the existing config (which loads `.env`):

```powershell
npx prisma format --config prisma7.config.ts
npx prisma validate --config prisma7.config.ts
npx prisma generate --config prisma7.config.ts
npx prisma migrate status --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
node prisma/tests/constraints.cjs
```

Before deploying to another database, inspect its non-system schemas, tables,
types and migration history. Deploy the initial migration only to an empty
application schema. If unmanaged objects or data exist, stop and plan a baseline
or data-preserving migration; do not reset, use `db push`, or mark this
migration applied without verifying that the database matches it.

The constraint test uses temporary fixture rows inside a transaction that always
rolls back. It is intended for a migrated development/test database and never
seeds persistent application data.

## Storage and database guarantees

- Exactly 17 application tables. Entity IDs use PostgreSQL UUIDs; Prisma
  supplies `uuid()` on creation. Raw SQL callers must supply IDs and, on tables
  with an update timestamp, `updated_at` values. Prisma maintains `@updatedAt`
  on those tables; raw SQL callers must maintain it themselves. Users have a
  required, unique `sub` and no update timestamp.
- Timestamps are `timestamptz(3)`; JSON fields use JSONB. Audit actors are
  required foreign keys named `created_by` and `updated_by` on calculators and
  versions.
- Question and option weights are `numeric(5,2)` percentages in 0..100.
  Scores/thresholds use `numeric(7,4)`.
  Use Decimal arithmetic in services, including rounding at persistence
  boundaries.
- SQL CHECKs enforce positive versions, bounded question
  weights/scores/thresholds, bounded option weights and nonnegative attempt counts, and
  prevent self-parenting. NaN is rejected as well. Cross-row weight sums are
  deliberately unrestricted.
- Version numbers are unique within their parent. Feedback is unique per
  assessment/reviewer. Each training run can produce at most one model.
- The composite parent FK enforces equal `calculator_version_id` for parent and
  derived model without adding scope columns. Its supporting composite unique
  index is required by PostgreSQL, despite `id` already being a primary key.
- Existing domain FKs and notification/subscription user FKs use
  `ON DELETE RESTRICT ON UPDATE NO ACTION`, including optional FKs. Historical
  rows cannot disappear through cascades. Even draft child removal must be
  explicit, in dependency order. User deletion with history is blocked;
  anonymization requires a separate product policy.
- `notifications`, `push_subscriptions` and `push_deliveries` are included in
  `20261205000000_init` alongside the other application tables. The two local
  migrations were consolidated before application data was added, then reapplied
  to the empty local development database via reset. Notification `type` is a
  string; optional payload `data` is JSONB and `read_at` is nullable.
  Subscriptions store a unique endpoint and the required `p256dh`/`auth` keys.
- Delivery rows are unique per notification/subscription pair, with an index on
  `push_subscription_id`. Both delivery FKs use `ON DELETE CASCADE`; only the
  tracking rows disappear when either parent is deleted. Attempts default to 0
  and cannot be negative. Status defaults to PENDING (awaiting delivery/retry).
  SENT means the external push service accepted the notification, with that
  acceptance time stored in `sent_at`; it does not mean the recipient viewed it.
  FAILED means permanent failure or exhausted retries. The future delivery
  service must enforce attempt/status/timestamp updates and ensure the recipient
  owns the target subscription in the same transaction. Ownership is not
  enforced by the two independent ID foreign keys.
- Indexes cover ordered questions/options/decisions, model assessment history
  `(model_version_id, created_at)`, job claiming `(status, created_at)`, expired
  leases `(status, lease_expires_at)`, and reverse FK lookups. Existing leading
  columns of unique/primary indexes are reused, including feedback's
  `(assessment_id, reviewer_id)`; there is no redundant assessment-only index.

## REST-phase transaction responsibilities

These rules are not supplied by simple ID foreign keys. Validate them against
the same locked/versioned records in the write transaction; ordinary preflight
reads alone do not prevent concurrent changes.

- A calculator's public model must belong to that calculator through its
  calculator version. Publish only READY model/questionnaire versions. The
  nullable pointer is the sole public selection; no separate public status.
- Parent scope is enforced by the composite FK. The service must still validate
  lineage semantics, prevent multi-model cycles, and enforce the relationship
  between `source`, parent model and originating training run.
- A question scoring rule must use a question from its model's calculator
  version. Every option rule must use an option belonging to that rule's
  question. Every decision rule must use a decision from that model's calculator
  version.
- On READY, require exact Decimal sum of question weights = 100, complete and
  type-compatible scoring rules, option percentage totals, and decision thresholds in
  nondecreasing threshold order by decision position, with coverage starting at 0.
  Validate ordering/positions and any allowed answer combinations in the
  service. DRAFT must remain saveable with incomplete weights.
- Preserve READY versions used by assessments, public pointers or training.
  Editing children updates the calculator/model version's audit actor/time in
  the same transaction. Clone versions for changes that would rewrite history.
- Allocate `version` per parent with concurrency control and retry on composite
  unique conflicts; no version counters are stored.
- Assessments must use the actual selected READY model, valid answers and a
  decision from that model's questionnaire (and scoring rules). Persist the
  computed score/decision together; anonymous `user_id` is allowed.
- Feedback requires a CLINICIAN reviewer. Its decision must belong to the
  assessment model's questionnaire; never overwrite the assessment's decision.
- A training run's base model and source assessment models are independently
  selected but must share the same calculator version. Freeze samples, labels,
  consensus provenance and `dataset_frozen_at` atomically. Each sample's label
  must belong to that questionnaire. Enforce consensus/reviewer rules from
  config.
- Enforce training status/stage transitions, lease ownership, cancellation and
  attempts atomically. Store worker output in the run; create a result model
  only after clinician confirmation of a successful run, within the base model's
  questionnaire. The unique `training_run_id` prevents duplicate acceptance.

SINGLE_OPTION contributes question weight * selected option percentage / 100;
SUM_SELECTED uses the sum of selected option percentages. Every weighted option
group must sum to 100. YES_NO and ANY_SELECTED contribute zero or full question
weight. Decision `min_score` is
inclusive. Equal thresholds are allowed; the highest eligible decision position wins.

## Initial verification

`20261205000000_init` is generated from the empty schema with:

```powershell
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script --output initial.generated.sql --config prisma7.config.ts
```

The committed migration adds an atomic BEGIN/COMMIT and the documented SQL
CHECKs to the generated DDL. Keep those additions when regenerating an unapplied
initial migration; never edit a migration once deployed to shared environments.

## Option percentage migration

`20261216000000_option_weight_percentages` normalizes existing option groups to
100.00 using largest remainders (ties: option position, then ID), then changes
the column to numeric(5,2) with a 0..100 check. All-zero draft groups stay zero
and cannot be confirmed. This changes SINGLE_OPTION scoring for future assessments:
question weight * selected option percentage / 100. SUM_SELECTED uses the sum of
selected percentages. Existing assessment scores and frozen training snapshots,
proposed formulas and reports remain unchanged.

Deploy API, app and worker together after applying migrations. New frozen payloads
carry `scoringVersion: 2`; legacy runs with weighted options must be retrained and
cannot be accepted into a new draft. Existing linked models remain accessible.

## Production configuration and health

The API keeps the existing PrismaPg connection-string mechanism. For RDS use:

`postgresql://<username>:<encoded-password>@<rds-endpoint>:5432/cdss?sslmode=verify-full&sslrootcert=/run/certs/rds-global-bundle.pem`

Mount the trusted RDS CA bundle read-only and make it readable by the API user.
The installed pg-connection-string parser reads sslrootcert into ssl.ca;
verify-full preserves certificate and hostname verification. Do not use no-verify,
NODE_TLS_REJECT_UNAUTHORIZED=0 or rejectUnauthorized:false. No RDS connection
was made during this phase; actual deployment must test valid CA success and
invalid CA/hostname failure. Local non-TLS PostgreSQL URLs remain supported.
Prisma CLI uses a different connector. Keep the API DATABASE_URL above unchanged.
For Compose migration set MIGRATION_DATABASE_URL in the same root .env:

`postgresql://<migration-user>:<encoded-password>@<rds-endpoint>:5432/cdss?sslmode=verify-full&sslaccept=strict&sslcert=/run/certs/rds-global-bundle.pem`

Compose maps it to the migration container's existing DATABASE_URL. The migration
command checks for a nonempty value only when executed; ordinary startup does not
require migration credentials. Both services retain the read-only CA mount.
The installed Prisma 7.10.1 CLI accepted a hostname mismatch with the API-style
sslrootcert URL during local tests. With sslaccept=strict and sslcert, trusted TLS
succeeded and untrusted certificates/hostname mismatches were rejected. Do not
reuse the API-style URL for migrations or assume sslmode alone enables verification.
These local checks do not replace actual RDS verification at deployment.

Installed PrismaPg accepts pg PoolConfig and constructs pg.Pool from it.
PoolConfig supports max, connectionTimeoutMillis and idleTimeoutMillis; the
installed pg-pool default max is 10. Current application passes only connectionString,
so no application pool override has been introduced. Prisma legacy connection_limit
URL options must not be assumed to control this adapter's pool. A later measured
pool change should pass supported PoolConfig properties explicitly.

Startup validates DATABASE_URL, Cognito settings, literal boolean feature flags,
enabled Redis URLs, RabbitMQ settings and the worker token when RabbitMQ/training
is enabled. Disabled features do not require connection credentials. RabbitMQ
heartbeat accepts 0..65535 seconds (0 disables heartbeats); connection timeout and
reconnect delay accept 1..300 seconds. Preserve heartbeat 60, timeout 10, delay 5.
Tokens must be nonempty without whitespace, matching Python Settings rules.
Keep actual .env files private and ignored. API_HOST remains 127.0.0.1 by default;
set 0.0.0.0 for a container. Port 3001 and prefix /api/v1 are unchanged.

GET /api/v1/health/live returns 200 without dependency checks.
GET /api/v1/health/ready checks SELECT 1 using one shared, short-lived pg Client
with the same DATABASE_URL/TLS settings. Connection timeout is 1500 ms; the probe
deadline is 1800 ms and closes its socket, including a stalled query. The HTTP
response bound remains two seconds. Application Prisma pool settings are unchanged. PostgreSQL failure returns 503
with only status unavailable. PostgreSQL success returns 200: status ok or degraded,
with optional rabbitmq/cache/rateLimit states disabled, ok or unavailable.
Optional outages do not take the whole API out of service: cache falls back,
messaging recovers asynchronously, and rate limiting already fails open except
training creation, which fails closed. Health reuses existing connection state;
it opens no new broker/Redis connection. These endpoints have no auth or user
rate-limit guards; restrict external exposure at the future reverse proxy if needed.

The previously populated VAPID_PRIVATE_KEY in the tracked example must be treated
as exposed. If used anywhere, manually replace the key pair and plan subscription
renewal. Removing the value does not remove Git history. No external rotation was
performed. VAPID values stay empty in examples; PUSH_ENABLED=false needs no keys.

## API container builds (Phase 2)

Build context is api/, not the repository root:

```sh
docker build --platform linux/arm64 --target runtime -t cdss-api:<revision> ./api
docker build --platform linux/arm64 --target migration -t cdss-api-migration:<revision> ./api
```

The runtime starts `node dist/src/main.js`, matching the current Nest output
(the existing package script `start:prod` points to dist/main and is not used by
the container). Generated Prisma TypeScript is compiled together with src; the
runtime includes compiled generated client files under dist/src/generated/prisma.
Generate uses a public, non-routable-to-production build placeholder URL only
because prisma7.config.ts requires DATABASE_URL. No build step migrates a DB.

Node 24 Debian Bookworm slim supports the application engine requirements.
The major-version base tag receives patch updates; dependency versions use npm ci
and package-lock.json. For byte-identical release rebuilds, record/pin the resolved
base digest and Debian package versions in the release process.

The migration target intentionally retains lockfile-installed development tools,
including the Prisma CLI. It shares the dependency layer but does not include
application source or compilation output. This is larger than a bespoke CLI image
but avoids a second dependency manifest or runtime CLI downloads.

Execute exactly once before updating the API, with the corresponding revision:

```sh
docker compose -f docker-compose.prod.yml --profile migration run --rm --no-deps migration
```

This command is documentation, not an instruction to run against a shared DB now.
Run the command from repository root. Set MIGRATION_DATABASE_URL in the existing
root .env; do not pass that entire file directly to docker run, which would use
the API DATABASE_URL without the Compose mapping. Configure CLI TLS using
the Prisma migration connector; the API uses the pg adapter. No migration occurs
on API startup. In Phase 3, use this target as an explicitly invoked one-shot
Compose service, not part of every API restart. Use runtime secrets and CA mounts
there, with no secrets supplied through Docker build args.

The image uses the existing node user and exec-form CMD for shutdown signals.
API_HOST=0.0.0.0 is image-specific; local defaults remain unchanged. Health check
policy is deferred to Compose; Node can perform HTTP checks without curl/wget.
The .dockerignore uses an input allowlist; local generated Prisma files are excluded
and regenerated in the build, preventing Windows artifacts from entering Linux.

Runtime pruning also omits optional dependencies: Prisma CLI is otherwise retained
through @prisma/client's optional peer. The migration target keeps these tools.
