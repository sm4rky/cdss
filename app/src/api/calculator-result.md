# Calculator result and clinical feedback

The existing `/results/:id` route and role-based layouts are unchanged. Result
summary, metadata and role-dependent feedback share one page. No preview,
resubmission, frontend scoring, or current-publication lookup runs on this page.

## Result access

The submit response remains under `assessmentKeys.result(subject, id)`. The
questionnaire adds display context from its already-loaded form: calculator
name, questionnaire version and question counts. The original score, decision,
IDs and timestamp are taken directly from the persisted submit response. This
context is frontend-only cache metadata, not a new backend field or contract.

`useAssessmentResult` observes this account-scoped in-memory receipt with
skipToken; it cannot request an arbitrary assessment. `useAssessment` retrieves
the original assessment only after the existing backend user lookup verifies a
CLINICIAN. It supplies the original questionnaire/model versions, decision
options and myFeedback. The public receipt and clinician detail are independent:
feedback loading/failure never hides a receipt already displayed.

Anonymous/PUBLIC refresh or a full redirect clears the in-memory receipt. There
is no public or owner-authorized GET result endpoint in the backend. The page
therefore explains that the result is unavailable and offers Return to calculators;
it never opens the clinician endpoint to public users. A clinician returning from
sign-in can retrieve that assessment through the existing authorized detail API.
The submit response does not contain a displayed model version number; that field
is shown only when authorized detail data makes it available. UUIDs are not used
as decorative metadata. No clinical data is persisted to browser storage or URLs.

## Personal feedback

The Clinical feedback section uses the actual application role, never Cognito
claims alone. Guests receive Sign in. PUBLIC receives Sign in with another
account. Clinicians load their own saved feedback before a form is shown. No
other reviewers' decisions or counts are rendered.

The form uses original decision options sorted by position and has no initial
model-decision selection. `usePutMyFeedback` / `putMyFeedback` send exactly
`{ decisionOptionId }`. A synchronous lock prevents concurrent duplicate clicks.
The confirmed response updates only the initiating account/assessment's
myFeedback cache before existing assessment caches are invalidated. Score and
original calculated decision remain unchanged.

Saved feedback shows Feedback submitted, the reviewer's decision and Edit
feedback. Edit initializes from the saved decision; Cancel discards local edits
without a request. Failures keep the selected decision and allow retry. Feedback
GET failures are displayed separately with Retry feedback, never interpreted as
an empty myFeedback. Account changes remount local form state and use distinct
query keys.

**Delete is unavailable:** DELETE /assessments/:id/feedback/me was deliberately
removed earlier. No deletion API, hook, button or dialog is invented in this task.

## Authentication return flow

`useLogin` reuses signinRedirect and the existing callback state. It validates
returnTo through getPostLoginDestination before redirecting. Only the internal
result URL is passed; no answers, tokens or result data enter auth state.

Account switching explicitly uses `prompt=login select_account`, not silent
sign-in. Cognito documents prompt behavior for managed login; classic hosted UI
does not support it, and federated selection depends on the IdP. The repository
does not declare the deployed branding version, so live account switching needs
to be verified with the configured pool/IdP. No Cognito configuration was changed.
See [AWS authorization endpoint documentation](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html).

A redirect returning as CLINICIAN can retrieve the result and review it. Returning
as PUBLIC cannot restore an anonymous receipt without a new authorized backend
retrieval capability. No role is assigned locally and no automatic login loop is
introduced.

## Files and verification

Created:
- src/components/assessments/assessment-result-summary.tsx
- src/components/assessments/clinical-feedback-section.tsx
- src/lib/assessment-result.ts
- src/api/calculator-result.md

Updated:
- src/pages/calculator-result-page.tsx
- src/pages/calculator-question-page.tsx (display context in the existing receipt)
- src/hooks/use-assessments.ts (receipt observation and confirmed feedback cache)
- src/hooks/use-login.ts (safe return URL and explicit interactive switch)
- src/schemas/assessment.schema.ts (frontend receipt display context)
- tests/routing.test.mjs

Reused: getAssessment/useAssessment, putMyFeedback/usePutMyFeedback,
useCurrentUser, useLogin, assessmentKeys, submittedAssessmentSchema,
assessmentDetailSchema and feedbackSchema. The API layer and backend were not
changed.

Tests exercise actual React routes, layouts and hooks against mocked Axios
transport: receipt rendering, role-specific access, authorized retrieval,
login/switch destination, original options, create/update/cancel, duplicate
clicks, retry, cache isolation and safe error states. Browser visual verification
could not run: the browser access host was unavailable and native Chrome window
capture failed twice. Real Cognito/IdP switching was not executed.

Final verification: all 192 frontend tests pass. ESLint, TypeScript and the
production build pass; Vite retains its existing large-bundle warning. No
backend API, database schema or migration changed. No commit or push was made.

## Result polish (Unslop)

Applied the agreed light refinement using Unslop by Damir Sokolovsky
(@heydamir): score 32px and decision 24px; score display uses at most one decimal
without changing the stored value or the score visualization input. Metadata
uses inline label/value groups that wrap naturally. Guest/PUBLIC sign-in is
outline; clinician Submit feedback remains primary. The existing palette, font,
content width and bottom disclaimer are preserved.

Chrome verification succeeded for the current live result on desktop and a
440px mobile viewport. DevTools/device emulation was closed afterward. Six
related tests, lint and production build pass.
