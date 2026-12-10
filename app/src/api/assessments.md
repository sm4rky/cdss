# Assessments data layer

API functions and TanStack hooks are ready for screens to call. No pages, routes,
components or browser storage are changed.

Like calculator management, every API function validates request and response
with Zod, uses the shared Axios client, accepts AbortSignal and preserves original
Axios errors. The first argument is the token; pass `undefined` for guest form,
preview and submit requests. Authenticated-only functions reject missing tokens.
There is no DELETE feedback API or model selector for assessment-form.

API functions in `@/api/assessments.api`:

- `getAssessmentForm(token, calculatorId, signal?)`
- `previewAssessment(token, calculatorId, body, signal?)`
- `submitAssessment(token, calculatorId, body, signal?)`
- `getAssessments(token, query?, signal?)`
- `getAssessment(token, assessmentId, signal?)`
- `getAssessmentStats(token, query?, signal?)`
- `putMyFeedback(token, assessmentId, { decisionOptionId }, signal?)`

Execution body: `{ modelVersionId, answers: [{ questionId, value }] }`.
Value is boolean, one option UUID or an array of option UUIDs. Skipped answers
can be omitted; false stays false. Scores remain decimal strings.

Hooks in `@/hooks/use-assessments`:

```ts
const form = useAssessmentForm(calculatorId);
const preview = usePreviewAssessment(calculatorId);
const submit = useSubmitAssessment(calculatorId);
const history = useAssessments({ page: 1, pageSize: 10, hasFeedback: 'false' });
const detail = useAssessment(assessmentId);
const stats = useAssessmentStats({ calculatorId, calculatorVersionId, modelVersionId });
const feedback = usePutMyFeedback(assessmentId);
// Called by a future screen's event handler:
await preview.mutateAsync({ modelVersionId, answers });
await feedback.mutateAsync({ decisionOptionId });
```

Hooks use the existing Cognito provider and useCurrentUser initialization flow.
Guests and authenticated users can execute; only verified clinicians can read
history/details/stats and write feedback. No requests are made until the hook is
mounted or mutation is called. No UI module imports these hooks yet.

List filters: page (default 1), pageSize (10, max 100), search (trimmed, max 200),
calculatorId, calculatorVersionId, modelVersionId, decisionOptionId, from, to,
hasFeedback ('true'/'false'), sortBy (createdAt/score, default createdAt),
sortDirection (asc/desc, default desc). Stats accepts the three scope IDs and
from/to. Dates are real inclusive UTC YYYY-MM-DD dates with validated ordering.

assessmentKeys exposes account-scoped root/form/list/detail/stats factories.
Filters are normalized in keys. Tokens are excluded. Submit and feedback cancel
stale reads and invalidate history/detail/stats for the initiating account, even
if the active account changes while the request is in flight. Preview writes no
history cache; submitted results are not inserted into clinician-detail cache
because those response shapes and access rights differ.

Mutation retries are disabled. MODEL_VERSION_CHANGED and USER_NOT_INITIALIZED
remain in the original Axios response for future UI handling; the API layer does
not navigate, reload forms or silently retry a submit.

Verification: `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build` in app/.
