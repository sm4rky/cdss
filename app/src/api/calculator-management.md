# Calculator management data layer

The UI routes remain untouched. Import the data hooks when designing the screens.
Existing public selection continues to use `getPublicCalculators` and
`usePublicCalculators`, without an Authorization header.

## Schemas and types

`@/schemas/calculator-management.schema` exports request/response Zod schemas and
inferred TypeScript types for calculators, questionnaire versions, model versions,
publication and scoring rules. `@/schemas/pagination.schema` exports
`PaginationQuery`, its defaults and the paginated response schema factory.

The calculator list returns `{ items, total, page, pageSize, totalPages, counts }`.
`getManagedCalculators(token, query, signal?)` accepts `page`, `pageSize`, `search`,
`publication: all|published|unpublished`, `sortBy: name|updatedAt` and
`sortOrder: asc|desc`. Defaults are page 1, pageSize 10, all, name and asc.
Search is trimmed and capped at 200 characters. `counts` contains all, published
and unpublished totals after search but before publication filtering/pagination.
`total` applies search and publication. Query keys include all normalized filters.

`getCalculator(token, calculatorId, signal?)` returns a required `versions` array
with every questionnaire summary, without pagination. There is no GET /versions,
no getQuestionnaireVersions function and no useQuestionnaireVersions hook.
Use `useCalculator(calculatorId).data?.versions` when building the UI.

The three GET details functions (`getCalculator`, `getQuestionnaire`, `getModel`)
also return required `assessmentSummary: { totalSubmitted, totalWithFeedback }`.
These are all-time counts scoped to the calculator, questionnaire version, or
model version respectively. `totalWithFeedback` counts assessments with at least
one feedback, regardless of the number of reviewers. Empty scopes return zeros.
The detail schemas/types are `calculatorDetailsSchema` / `CalculatorDetails`,
`questionnaireDetailsSchema` / `QuestionnaireDetails`, and
`modelDetailsSchema` / `ModelDetails`; `AssessmentSummary` is shared.
List and mutation response contracts are unchanged.
All three Overview tabs render Total assessments and With feedback inside their
existing details metadata grid through `AssessmentSummaryFields`, using grouped
integers including zero. No separate section or statistics request is needed.
Calculator Overview shows Name, an optional Published badge under Publication,
the two counts, Created and Updated. Edit opens `CalculatorRenameDialog`; Save
renames the calculator and Cancel discards changes. The existing questionnaire
and model publication selector remains below the details in calculator Overview.
The existing design direction follows Unslop by Damir Sokolovsky
([@heydamir](https://x.com/heydamir)), licensed under CC BY 4.0.

Every API function corresponds to a single backend endpoint, validates its input
and response, and preserves Axios errors. Management functions receive an explicit
Cognito access token. Read functions accept AbortSignal and hooks forward query
cancellation. UUIDs are used in all paths and payload references.

Weights and thresholds are strings. Question weight accepts 0..100 with scale 2;
option weight is a 0..100 percentage with up to 2 fractional digits; minScore accepts
0..100 with scale 4. Empty rule arrays can be saved as drafts. Confirmation sends
the request to backend validation; it does not imply publication.

## Hooks

```ts
const calculators = useManagedCalculators({ page: 1, pageSize: 20 });
const versions = useCalculator(calculatorId).data?.versions;
const detail = useCalculator(calculatorId);
const questionnaire = useQuestionnaire(calculatorId, calculatorVersionId);
const model = useModel(calculatorId, calculatorVersionId, modelVersionId);
```

Mutation hooks: `useCreateCalculator`, `useRenameCalculator`,
`useCreateQuestionnaire`, `useSaveQuestionnaire`, `useConfirmQuestionnaire`,
`useCreateModel`, `useSaveModelScoring`, `useConfirmModel`,
`useCalculatorPublication`. Use their standard TanStack Query `mutateAsync`,
`isPending`, `error` and `reset` interfaces.

Hooks use the existing Cognito provider and `useCurrentUser` to require a verified
CLINICIAN account before management requests. The backend remains the authority
for permissions. Pages should retain RequireClinician and handle role/error states.

Each account, calculator, questionnaire, model and pagination parameter set has a
separate query key. Mutation completion writes the matching detail cache, then
invalidates management queries. Rename and publication/unpublication also
invalidate `['calculators', 'public']`. In-flight mutations keep the initiating
account/scope even if the account or route changes before completion.

`getCalculatorApiError(error)` preserves `{ status, field, messages }` for a future
form to display backend row-level validation. The data layer does not display
alerts, navigate, clear form input, or retry mutations automatically.

## Verification

Run from app/: `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`.
New tests mock Axios transport and OIDC identity while exercising actual schema,
endpoint and hook behavior. No management data was written to the real backend
for this data-layer task.

