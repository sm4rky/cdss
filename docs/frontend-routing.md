# CDSS frontend routing and authorization foundation

The routing foundation now has responsive application shells and a separate FocusedLayout for questionnaire execution. Calculator selection is implemented; other feature pages remain placeholders. See [application-layouts.md](application-layouts.md) for the current architecture, route-to-layout mapping, navigation and verification. The original routing implementation notes below describe the earlier foundation. All project imports use the existing `@/` alias.

## Route and permission matrix

Public routes allow anonymous users, authenticated PUBLIC users and authenticated CLINICIAN users:

- `/` — replace with `/calculators`.
- `/calculators` — CalculatorSelectionPage, calculator selection.
- `/calculators/:id/versions/:versionId/questions/:position` — CalculatorQuestionPage, reused for every question position.
- `/results/:id` — CalculatorResultPage. Here `id` identifies an assessment, not a calculator. Public frontend routing does not authorize unrestricted access to assessment records; backend record access must be enforced independently.

The question route uses the calculator ID and the database questionnaire version ID (not a human-readable version number). `position` is a one-based questionnaire position, not a database question ID. There is one dynamic question route and one placeholder component, with no hardcoded question count, content, navigation, state or calculator API integration.

Clinician routes allow only authenticated users whose application role was retrieved successfully from the backend as CLINICIAN:

- `/calculators-management` — Calculator management.
- `/calculators-management/:id` — Calculator details.
- `/calculators-management/:id/versions/:versionId` — Questionnaire version details.
- `/calculators-management/:id/versions/:versionId/edit` — Questionnaire builder.
- `/calculators-management/:id/versions/:versionId/models/:modelId` — Model version details.
- `/calculators-management/:id/versions/:versionId/models/:modelId/edit` — Model weight editor.
- `/assessments` — Assessment history.
- `/assessments/:id` — Assessment details.
- `/training` — Training runs.
- `/training/new` — Training configuration.
- `/training/:id` — Training run details.

System routes:

- `/auth/callback` — matched independently of application layout/user resolution; renders nothing while the existing OIDC AuthProvider processes the redirect.
- `*` — Not Found placeholder; no automatic login.

There are no dedicated routes for `/login`, `/home`, `/dashboard`, `/calculator`, `/calculators/:id/run`, `/questionnaires`, `/models` or `/notifications`; these resolve to Not Found. The old singular calculator run URL is also removed. Questionnaire and model management remain nested under their owning calculator.

## State handling

- Anonymous: public routes render PublicLayout; clinician routes replace the current history entry with `/calculators`. They never initiate Cognito login.
- Authenticated PUBLIC: public routes render PublicLayout; clinician routes render Forbidden.
- Authenticated CLINICIAN: both public and clinician routes render ClinicianLayout using the same public page components and definitions.
- Authentication initializing: render nothing until the SDK resolves it.
- Authenticated, application user pending: render nothing until the backend user/role resolves; do not redirect a clinician prematurely.
- Application user retrieval error or invalid role response: use the public layout and deny clinician access with Forbidden. An older cached CLINICIAN role is not used after the query enters an error state.

AuthProvider still owns Cognito authentication. QueryClientProvider is reused. ApplicationLayout calls the existing useCurrentUser hook once at the shared route level; it reuses the current `/me`, 404-to-ensure and one-time 401 renewal behavior. The layout stays mounted across public/clinician route transitions. Existing query focus/reconnect behavior is preserved; navigation itself does not trigger repeated auth requests.

ApplicationLayout forwards authentication state and the verified application user through Outlet. RoleBasedLayout selects PublicLayout or ClinicianLayout for normal routes. FocusedLayout is a sibling route branch for all questionnaire execution routes, regardless of role. Shells forward the existing route context. RequireClinician remains the single nested authorization guard; layout selection does not grant access.

## Callback and sign-out

The registered callback URL remains unchanged. onSigninCallback still removes the OAuth callback URL using location.replace, with the existing same-origin returnTo validation. Its fallback and an explicit root returnTo resolve to `/calculators`.

Sign-in and sign-out hooks are unchanged. Sign-out continues using the registered Cognito logout return URI `/`; the index route replaces it with `/calculators`. No Cognito registration, backend, database, migration or Vite/service-worker configuration is changed.

## Files added in this task

- `app/src/app/routes.tsx` — complete route tree.
- `app/src/layouts/application-layout.tsx` — shared authentication/user resolution and layout selection.
- `app/src/layouts/public-layout.tsx`, `clinician-layout.tsx` — pass-through layouts.
- `app/src/guards/require-clinician.tsx` — centralized clinician guard.
- `app/src/lib/auth-callback.ts` — existing safe returnTo behavior extracted for verification and calculator fallback.
- `app/src/pages/calculator-selection-page.tsx`, `calculator-question-page.tsx`, `calculator-result-page.tsx`.
- `app/src/pages/calculator-management-page.tsx`, `calculator-details-page.tsx`.
- `app/src/pages/questionnaire-version-page.tsx`, `questionnaire-builder-page.tsx`.
- `app/src/pages/model-version-page.tsx`, `model-weight-editor-page.tsx`.
- `app/src/pages/assessment-history-page.tsx`, `assessment-details-page.tsx`.
- `app/src/pages/training-runs-page.tsx`, `training-configuration-page.tsx`, `training-details-page.tsx`.
- `app/src/pages/forbidden-page.tsx`, `not-found-page.tsx`.
- `app/tests/routing.test.mjs` — rendered routing and permission tests.
- `docs/frontend-routing.md` — this handoff.

## Existing files modified in this task

- `app/src/App.tsx` — replaces the temporary sign-in demo with RouterProvider.
- `app/src/main.tsx` — keeps the same providers, delegates safe callback destination resolution.
- `app/src/types/auth.ts` — adds the Outlet context contract.
- `app/package.json`, `app/package-lock.json` — adds jsdom as a development-only dependency; the existing Node test command is unchanged.
- `app/tests/register-alias.mjs` — extends the existing native Node test resolver to handle extensionless aliases and TSX using the already-installed TypeScript compiler.
- `app/eslint.config.js` — narrowly allows the pre-existing badgeVariants/buttonVariants/tabsListVariants exports in their three generated UI files so the full lint script passes; UI source is unchanged.

Pre-existing uncommitted auth/API/query-client/sign-out files are reused and are not reimplemented by this task.

## Verification

Run from `app/`:

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

37 tests pass, including the original API/logout URL tests and 23 routing/callback tests. The permission tests cover every public and clinician route for anonymous, PUBLIC and CLINICIAN users; direct nested model access; training/new versus training/:id; history replacement; pending SDK/application user; 401/403/503 or invalid backend role; cached-role refetch failures; sign-out with old cached user data; callback independence; safe post-login destinations; all excluded paths; and user lookup request counts across navigation. Additional calculator workflow tests verify that multiple question positions use the same route definition and the same CalculatorQuestionPage for all three user states, preserving calculator ID, database version ID and question position as distinct route parameters.

## Calculator workflow routing update

The public workflow is now selection at `/calculators`, a reusable question page at `/calculators/:id/versions/:versionId/questions/:position`, and an assessment result at `/results/:id`. The previous run and assessment-result placeholders have been renamed/replaced with CalculatorQuestionPage and CalculatorResultPage; their obsolete source files/imports were removed.

Modified: `app/src/app/routes.tsx`, `app/src/guards/require-clinician.tsx` (redirect destination only), `app/src/lib/auth-callback.ts` (default destination only), `app/tests/routing.test.mjs`, and this document. Renamed/replaced: `calculator-run-page.tsx` to `calculator-question-page.tsx`, and `assessment-result-page.tsx` to `calculator-result-page.tsx`, both under `app/src/pages/`. CalculatorSelectionPage, layout resolution, auth/current-user hooks, clinician route definitions and backend contracts are unchanged. No dependencies, calculator layout, workflow provider/state, question counts, calculator API calls or business UI were added.

Tests use actual React, React Router, TanStack Query and schema parsing with jsdom, a fixture OIDC context and an Axios transport stub. They do not call live Cognito or the backend and do not prove a real Google sign-in/sign-out round trip. That remains a live verification step when sign-in controls are connected to the future UI.

TypeScript checking is included in the production build (`tsc -b`). Full frontend lint passes. Production build passes with the existing Vite warning about a JavaScript chunk exceeding 500 kB; no chunking/infrastructure changes were introduced for this routing task.

Frontend guards only govern page rendering. Backend APIs must independently enforce CLINICIAN and assessment-record access. No commit or push was performed.
