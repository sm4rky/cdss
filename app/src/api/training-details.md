# Training Run Details

The existing `/training/:id` route has two tabs: Overview and Report. The management page, New Training dialog, app shell and routes are unchanged.

Overview follows `CalculatorOverview`: a Run details heading, one-column/mobile and two-column/desktop definition list, `gap-x-8 gap-y-6`, existing badges, links and full date formatting. Run details includes calculator/version references, status, agreement configuration, eligible assessment count and timestamps. Dataset allocation and decision distribution remain tables using reported counts. There is no outcome block or missing-category commentary.

Report contains Formula comparison followed by Model evaluation. The historical formula comparison still uses immutable base-model rules and the run's original proposed formula, matched by IDs. Decimal strings and exact changes remain intact. No baseline-retention or alternative-selection prose is rendered.

Model evaluation shows only the training result as a confusion matrix. Cells use primary blue intensity for counts and neutral styling for zeros, with dynamic decision labels, persisted row/column ordering, accessible row and column headers. The dataset selector uses the shared blue-underline Tabs component, defaults to Testing and updates metrics and matrix together. Metrics use the same three-column layout as Assessment Statistics, ordered Assessments, Decision error, Agreement. The centered matrix uses fluid square cells, right-aligned row labels and contained horizontal scrolling for larger decision sets. The visible axes description is removed; accessible headers retain the meaning. There is no base-model evaluation panel, bar chart, orange/green palette, outcome block or explanatory footer. Empty/invalid data stays unavailable, distinct from a real 0% agreement.

Data fetching reuses `useTrainingRun`, `useQuestionnaire`, `useModel`, account-scoped query keys, Axios, Cognito, Zod and abort signals. Questionnaire and base-model reads start in parallel after the run loads. Historical comparisons never fetch editable result-model scoring rules. Training list and Details now use the authenticated SSE hook for status synchronization; see [training-events.md](training-events.md).

Existing cancellation/accept hooks handle actions and cache invalidation. Cancellation uses backend state, including completion races. Create Model creates the single linked DRAFT and navigates to its model details page. A linked model exposes only View model. Confirmation remains model management's DRAFT-to-READY workflow. Nothing publishes a model or changes the historical report.

Files: `pages/training-details-page.tsx` orchestrates queries/header/tabs. Components under `components/training/` separate run overview, formula comparison, training-result evaluation and actions. `training-details-data.ts` owns decimal/date formatting and matrix validation. The outcome helper has been removed. The confusion-matrix component renders the training result only.

Tests cover dataset switching, historical formula source, missing data, cancellation and Create Model navigation. No backend, Prisma, worker, algorithm or dependency changes. No commit/push.

Design guidance: [unslop by Damir Sokolovsky (@heydamir)](https://heydamir.design/unslop), CC BY 4.0. This revision takes layout and chart styling directly from the existing Calculator overview and Assessment Statistics rather than introducing a separate visual style.
