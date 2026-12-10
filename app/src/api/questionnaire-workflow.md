# Dynamic questionnaire execution

Routes remain `/calculators`, `/calculators/:id/versions/:versionId/questions/:position`,
and `/results/:id`. `position` is the configured question position, not an ID or
necessarily a contiguous index. Progress uses the sorted index.

Start fetches the existing public assessment-form through getAssessmentForm and
TanStack Query, checks it against the selected calculator/version/model metadata,
and seeds assessmentKeys.workflowForm with that exact form. A publication change
between selection and Start asks the user to select again. Active snapshots do
not refetch, including on focus, reconnect, Previous, Next or browser history.
A missing snapshot never falls back to the current publication.

useAssessmentWorkflow (Zustand) holds metadata, a unique workflow ID, the owning
Cognito subject (or anonymous), answers keyed by question ID, and a submission
lock. It never stores the form or the current position. New runs clear old
answers; late responses from old runs cannot mutate new runs. No persistence
middleware, localStorage or sessionStorage stores clinical answers.

QuestionRenderer uses existing RadioGroup and Checkbox controls. YES_NO has no
backend options and explicitly requires boolean values. False is preserved.
Single/multiple selection uses option UUIDs; multiple selection can be [] and
unanswered questions are omitted. Questions remain optional. NUMBER exists in
the enum but cannot be confirmed/scored by the backend; it produces an explicit
unsupported state and blocks submission rather than inventing numeric rules.

Submit builds the validated DTO and calls useSubmitAssessment once. The
existing submit endpoint calculates and persists in one operation; no preview or
second calculation request is necessary. Concurrent clicks and navigation are
blocked during submission. Recoverable errors preserve all answers. A guest's
MODEL_VERSION_CHANGED response requires an explicit restart and never substitutes
a new model.

Successful submission clears the active workflow/snapshot and navigates to the
actual assessment UUID. Its server response is kept in memory under
assessmentKeys.result(subject, assessmentId) for the future result screen. The
result placeholder is unchanged; this task does not implement the full result
UI or call the clinician-only detail endpoint for guests.

FocusedLayout retains only CDSS and Exit. Its Base UI/shadcn-style alert dialog
confirms discarding entered answers, with initial focus on Continue.
React Router useBlocker allows step navigation but guards navigation away; native
beforeunload protects refresh/tab closure. Missing workflow state after refresh
or direct access returns to selection. Invalid IDs/positions and mismatched
versions show a safe unavailable state. Answers are not recovered after reload.

Files created:
- src/stores/assessment-workflow.ts
- src/lib/assessment-workflow.ts
- src/components/questionnaire/question-renderer.tsx
- src/components/questionnaire/questionnaire-navigation.tsx
- src/components/questionnaire/exit-assessment-dialog.tsx
- tests/assessment-workflow.test.mjs
- src/api/questionnaire-workflow.md

Files updated:
- src/pages/calculator-selection-page.tsx
- src/pages/calculator-question-page.tsx
- src/layouts/focused-layout.tsx
- src/hooks/use-assessments.ts (snapshot/result keys and pinned form options)
- tests/routing.test.mjs

Verification covers all three roles, real route/history transitions, option
ordering, preserved selections, exact payloads, concurrent clicks, retry, exit,
unsupported NUMBER, stale publications, and direct/mismatched URLs. Live browser
inspection used the existing published Synthetic UI verification calculator on
desktop and a 440px mobile viewport. No live assessment was submitted by that
visual check; submission paths are exercised against mocked Axios transport.

Final checks: all 180 frontend tests pass; ESLint, TypeScript and the production
build pass. Vite reports the existing large-bundle warning. No backend files,
authentication infrastructure, schemas or migrations were changed. Nothing was
committed or pushed.
