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
