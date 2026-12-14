# Clinician training API layer

Follows the standalone data-layer commits `aa57b33` (calculator management) and `c38d214` (assessments). No pages, components, routes, layout, toast, navigation, polling or SSE changes.

## Imports

| Import | Exports |
| --- | --- |
| `@/api/training.api` | `previewTrainingRun`, `createTrainingRun`, `getTrainingRuns`, `getTrainingRun`, `cancelTrainingRun`, `acceptTrainingRun` |
| `@/hooks/use-training` | `useTrainingRuns`, `useTrainingRun`, `useTrainingPreview`, `useCreateTrainingRun`, `useCancelTrainingRun`, `useAcceptTrainingRun`, `trainingKeys` |
| `@/schemas/training.schema` | Request/response Zod schemas and inferred types: `CreateTrainingRunRequest`, `TrainingConfig`, `TrainingListQuery`, `TrainingPreview`, `CreatedTrainingRun`, `TrainingRunSummary`, `TrainingRunsPage`, `TrainingRunDetail`, `TrainingReport`, `TrainingStatus`, `TrainingSplit`, `AcceptedTrainingModel` |

API functions take `(token, body/query/id, signal?)`, one function per HTTP operation. `getTrainingRuns(token)` defaults pagination/sorting. All use the existing Axios client (`/api/v1` prefix), validate inputs before transport and parse responses with Zod. HTTP/Axios errors propagate unchanged for existing error handling. Formula and model responses reuse model management schemas; decimal weights/thresholds remain strings.

## UI usage example (not wired into UI)

```tsx
import { createTrainingRunSchema } from '@/schemas/training.schema';
import { useTrainingPreview, useCreateTrainingRun } from '@/hooks/use-training';

// In a component: debouncedValues comes from the future UI layer.
const parsed = createTrainingRunSchema.safeParse(debouncedValues);
const preview = useTrainingPreview(parsed.success ? parsed.data : null, {
  enabled: previewRequested,
});
const create = useCreateTrainingRun();

async function onTrain() {
  const request = createTrainingRunSchema.parse(currentFormValues);
  const run = await create.mutateAsync(request);
  // run: { id, status: 'QUEUED', datasetFrozenAt } from HTTP 202.
  // Caller decides navigation/toast. Create reads current data again on the server.
  return run;
}
```

Preview is a query even though its transport is POST. `canTrain: false` with `EMPTY_SPLITS` reasons is a successful HTTP 200 result. Null/invalid input cannot fetch; `enabled` lets the caller gate valid requests. Preview keys contain both version IDs and all config fields, including ordinal confirmation/order, consensus threshold, seed and split percentages. Query cancellation reaches Axios via AbortSignal. No debounce or polling is implemented here.

List parameters: page, pageSize, calculatorId, calculatorVersionId, baseModelVersionId, status, from/to (inclusive UTC calendar days on backend), sortBy (createdAt/updatedAt/status), sortOrder (asc/desc). Defaults are page=1, pageSize=10, createdAt desc. Normalized values are shared by the key and request. All keys are scoped by OIDC subject, never access token. Detail fetches only with a valid UUID.

Cancel returns full training detail and can return an already terminal status; do not assume CANCELLED. Backend cancellation fences result acceptance while Python may finish its current work. Accept returns the existing model-management response. A first accept creates DRAFT; repeated accept may return a model already edited/confirmed through management APIs. Report/proposedFormula/resultModel are nullable in detail. Report preserves TRAIN/VALIDATION/TEST metrics, decision counts, confusion matrices/axes, selection, decimal parameter changes, ties and solver diagnostics from the stored worker report.

Mutations invalidate training list entries and the affected run detail, without putting a partial create/model response into the detail cache. Accept also invalidates the initiating account's calculator-management root: model lists live in questionnaire responses (`modelVersions`), rather than a dedicated models-list endpoint/key. Preview entries are not invalidated by training mutations. Cache invalidation retains the initiating subject/run when the account or hook inputs change during a mutation.

## Validation

- Typecheck: `node node_modules/typescript/bin/tsc -b` (there is no standalone typecheck script).
- Scripts: `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd test`.
- New tests use the actual worker `example-result.json` fixture consumed by backend training result tests, and response shapes selected by TrainingService and asserted by training e2e tests. Axios adapters are mocked; no live backend/Cognito pipeline was exercised.
- Covers six operations, 202 creation, valid insufficient-data preview, nullable lifecycle responses, decimal strings, HTTP error propagation, request validation, account-scoped/config-scoped keys, preview cancellation, role gates and mutation invalidation.
