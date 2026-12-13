# Training pipeline step 2A

Historical step-2A contract. [Step 2B](training-phase2b.md) now adds dispatch,
attempt leases, a result callback and a worker consumer to this foundation.

`TrainingModule` exports `TrainingService.createRun(input, requestedById)` for a
future clinician controller. There is no HTTP creation route, job publication,
worker invocation, result ingestion, SSE or UI in this step. Creation ends at
QUEUED; an authenticated internal claim changes it to RUNNING.

## Contract decisions from the existing code

- `worker/src/cdss_worker/training/core.py::validate_input` and its
  `worker/tests/fixtures/ordinal.json` are the worker input contract. The endpoint
  returns that payload directly, with no response envelope or extra config/audit
  fields. Decimal strings and `ScoringDto` field names are retained. See
  [the Python contract](../worker/TRAINING.md).
- The existing Prisma `TrainingSplit` omitted VALIDATION. The migration adds it.
  Existing run/sample fields did not freeze answers, questionnaire or formula;
  one nullable JSONB `TrainingRun.datasetSnapshot` now holds the full worker input.
  Existing `TrainingSample` stores the frozen label, split and audit provenance.
  No backfill from mutable sources is attempted. Historical runs lacking a
  snapshot cannot be claimed or read through these endpoints (409).
- `Assessment` has no draft/submitted flag. In `AssessmentsService.execute`, only
  submit creates a row; preview does not persist. All assessment rows are therefore
  submissions. Assessments from every model version in the chosen questionnaire
  version are considered, without restricting to the base model or public model.
- There was no dataset preparation config/seed DTO. The new explicit config below
  belongs to NestJS dataset preparation and is saved on the run. Python's solver
  parameters remain fixed by step 1; this config is not added to its payload.

## Service usage

```typescript
const run = await trainingService.createRun({
  calculatorVersionId,
  baseModelVersionId,
  config: {
    consensusThreshold: 0.75,
    seed: 42,
    splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 20 },
    ordinal: {
      businessOrderConfirmed: true,
      decisionOptionIds, // exact ascending decision-position order
    },
  },
}, verifiedClinicianId);
// { id, status: 'QUEUED', datasetFrozenAt }
```

The service validates plain callers with the same class-validator DTO conventions
as HTTP, rejects unknown config fields, checks the requesting user's CLINICIAN
role, model scope, READY model/questionnaire, scoring configuration and explicit
business ordinal order. Scoring methods and answer validation reuse the existing
assessment scorer; formula precision validation reuses `ScoringDto`.
NUMBER is rejected. ANY_SELECTED keeps its full-weight-if-nonempty behavior and
has no option weights. Omitted answers stay omitted and contribute zero.

Config is required, with no implicit defaults:

| Field | Validation |
| --- | --- |
| `consensusThreshold` | Finite number in [0.5, 1], inclusive |
| `seed` | Integer in [0, 4294967295] |
| `splitPercentages` | Positive integer percentages summing to 100 |
| `ordinal.businessOrderConfirmed` | Exactly boolean true |
| `ordinal.decisionOptionIds` | Unique UUIDs matching the model's complete decision order |

Only feedback by users currently having CLINICIAN role, with a decision ID from
this questionnaire version, counts as a vote. The existing unique
`(assessmentId, reviewerId)` constraint ensures one vote per reviewer. A unique
highest vote count wins only if `winningVotes / validVotes >= consensusThreshold`.
Ties and insufficient agreement are excluded; the threshold comparison uses
Decimal arithmetic. At threshold 0.5, an exact 50% unique winner is permitted.
Invalid stored answers on an otherwise eligible assessment fail creation instead
of silently producing a dataset the Python core would reject.

Splitting is deterministic and not stratified. IDs are ordered by SHA-256 of
`seed:assessmentId`, with ID tie-break; split counts use largest remainder
apportionment. Equal remainders prefer TRAIN, VALIDATION, TEST in that order.
The resulting assignments are persisted, not recalculated on GET. If any split
would be empty, creation returns 400. Missing individual classes in a split are
allowed, matching Python. Small datasets may require different percentages or
more eligible assessments.

One RepeatableRead transaction reads the source and writes run + snapshot + all
sample rows. A failure rolls everything back. All source reads in that transaction
see a consistent database snapshot, including model, assessment and feedback
relations. A single assessment `findMany` with nested filtered feedback uses
Prisma's batched relation reads, avoiding a query per assessment. No source is
read by GET. The snapshot arrays have stable question/decision position order,
option ID order in scoring rules and `(createdAt, id)` assessment order.

Audit provenance is stored only in `TrainingSample.labelProvenance`: feedback
IDs/reviewer IDs/decisions/update times, source model ID, submission time, winner
counts and consensus threshold. Worker samples contain only assessment ID,
answers, reference label and split. They contain no clinician identity.

## Internal endpoints

The existing global prefix applies: `/api/v1`.

Both endpoints require `Authorization: Bearer <TRAINING_WORKER_TOKEN>`. Configure
a private random secret using the empty placeholder in `api/.env.example`.
Missing/invalid client credentials and missing/blank server configuration produce
401 with a generic message. Comparisons use constant-time hashed tokens. The
guard does not log tokens or include them in responses; Cognito tokens and
clinician identity are not used for these internal routes.

| Method and path | Success | Other outcomes |
| --- | --- | --- |
| `POST /internal/training-runs/:id/claim` | 200 `{id, status: "RUNNING"}` | 400 malformed UUID; 404 absent; 409 wrong status or missing snapshot |
| `GET /internal/training-runs/:id/dataset` | 200 frozen Python input | 400 malformed UUID; 404 absent; 409 unless RUNNING with frozen snapshot |

Errors use Nest's existing exception response conventions. Claim performs a
conditional database UPDATE on ID + QUEUED + frozen snapshot. It sets startedAt
and increments attemptCount exactly once. Concurrent callers race on this UPDATE,
not on an application status check. Only one succeeds; later claims get 409.
No lease, retries or automatic restart after a RUNNING worker failure is introduced
in step 2A. GET is restricted to RUNNING, including rejection of finished states.

Worker GET contains exactly these top-level fields:

```text
questionnaireVersionId
baseModel: modelVersionId, calculatorVersionId, questions, decisionOptions, formula
ordinal: businessOrderConfirmed, decisionOptionIds
samples[]: assessmentId, answers[{questionId,value}], labelDecisionOptionId, split
```

`formula` contains full `questionRules[{questionId,weight,scoringMethod,optionRules}]`
and `decisionRules[{decisionOptionId,minScore}]`. It does not contain relation
names `questionScoringRules` or `optionScoringRules`.

## Migration and checks

Generate the local client and apply migrations to an explicitly selected database:

```powershell
cd api
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npm run typecheck
npm test -- --runInBand
npm run build
npx eslint src/training src/app.module.ts test/training-internal.e2e-spec.ts
npx prettier --check src/training src/app.module.ts test/training-internal.e2e-spec.ts
```

The new integration suite requires an **explicit disposable migrated PostgreSQL**
database. It intentionally does not fall back to application DATABASE_URL:

```powershell
$env:TRAINING_TEST_DATABASE_URL = '<disposable-test-database-url>'
npm run test:e2e -- --runInBand training-internal
```

It uses fixture records only, cleans up its records, tests actual transaction
rollback using an injected FK error after run insert, real simultaneous HTTP
claims, 404/409/401, source scope, clinician vote filtering, ties and agreement,
snapshot stability after feedback/answers/model/order edits, and passes the actual
GET JSON through Python `validate_input`. Python defaults to `worker/.venv`;
`TRAINING_TEST_PYTHON` can select another Python environment with worker dependencies.
Neither service runtime nor endpoint handling launches Python.

For the full existing E2E suite, also point DATABASE_URL at that disposable database.
Final step-2A verification applied all three migrations to isolated PostgreSQL 17
clusters and passed 17 unit tests, all 6 training integration tests, typecheck,
build, ESLint, Prettier and `git diff --check`. The full E2E suite passed 41/42:
the existing assessments statistics test expected January 1 but returned January 2
for its end-of-day timestamp (`api/test/assessments.e2e-spec.ts:572`). This also
reproduced in the standalone assessments suite with process TZ=UTC. The cause is
unresolved; assessments runtime/test files were not modified. Test clusters were
stopped afterward. No migration was applied to the application database. These
checks should not be interpreted as clinical validation.

Review points: required explicit ordinal confirmation, inclusive agreement cutoff,
non-stratified seeded splitting, no legacy snapshot backfill, and RUNNING-only
dataset access. Worker invocation/publishing and result persistence belong to 2B.
