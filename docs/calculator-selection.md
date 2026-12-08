# Calculator selection and public API

`/calculators` uses one page for anonymous, PUBLIC, and CLINICIAN visitors. Existing application layouts and clinician guards remain in place. No questionnaire execution, scoring, or management functionality is included.

## API contract

`GET /api/v1/calculators/public` is anonymous and accepts no parameters. The existing global `api/v1` prefix is retained. There is no global authentication guard, so this controller does not need a public-route decorator.

HTTP 200 returns an array, without an envelope:

```ts
Array<{
  id: string;                  // Calculator UUID
  name: string;
  calculatorVersionId: string; // Published questionnaire UUID
  version: number;             // Positive integer, for display
  modelVersionId: string;      // Published model UUID
}>
```

No published calculators produces `[]`. Results are ordered by calculator name, then calculator UUID. No weights, thresholds, questions, training data, or user information are exposed.

## Publication resolution

The existing publication pointer is `Calculator.publicModelVersionId`. Its `ModelVersion.calculatorVersion` relation determines the published questionnaire. Both model and questionnaire must have status `READY`; the questionnaire must have a positive version number and belong to the calculator being returned.

The service uses one relational Prisma `findMany` operation with a narrow `select`. It filters READY statuses in the query and checks calculator ownership before projecting the response. This ownership check is necessary because the publication foreign key only references the model ID; it does not enforce matching calculator ownership. There is no per-calculator query loop.

Each calculator has one publication pointer, so additional READY questionnaire/model versions do not add entries or override the published version. No schema or migration changes were made. READY is the confirmation state available in the current schema; this endpoint does not invent additional questionnaire/scoring completeness rules.

## Frontend behavior

The existing Axios client requests the public endpoint without an Authorization header. Zod validates UUIDs, name, and positive integer version before TanStack Query exposes the response. Requests receive the query's AbortSignal and cancel when the page unmounts. Automatic retry is disabled; the error state provides an explicit Retry button. Query's default refetch behavior remains enabled.

The page uses the installed shadcn Select, Button, Label, and Skeleton, plus Lucide ArrowRight. It starts without a selection. Loading, empty, and failed responses keep Start disabled; errors never expose backend messages. Only a selection present in the successful current response can start an assessment.

Start navigates to `/calculators/{id}/versions/{calculatorVersionId}/questions/1` with `{ modelVersionId }` in React Router state. The display version number is never used as the route ID. The question page remains a placeholder.

Layout uses semantic theme tokens, a 480px content width, a 400px form width, 44px controls, and 24px horizontal padding. The existing primary/ring tokens now use blue. The installed `next-themes` provider enables Light, Dark, and System through the root CSS class, defaulting to System. No theme picker, navbar, or sidebar was added.

## Files

Created:

- `api/src/calculators/calculators.module.ts`
- `api/src/calculators/calculators.controller.ts`
- `api/src/calculators/calculators.service.ts`
- `api/src/calculators/public-calculator.dto.ts`
- `api/test/public-calculators.e2e-spec.ts`
- `api/test/public-calculators-empty.e2e-spec.ts`
- `app/src/api/calculators.api.ts`
- `app/src/schemas/calculator.schema.ts`
- `app/src/hooks/use-public-calculators.ts`
- `app/tests/calculators-api.test.mjs`
- `docs/calculator-selection.md`

Modified:

- `api/src/app.module.ts`: register CalculatorsModule.
- `app/src/pages/calculator-selection-page.tsx`: selection page and workflow navigation.
- `app/src/main.tsx`: theme provider.
- `app/src/index.css`: blue primary/ring tokens in light and dark themes.
- `app/tests/routing.test.mjs`: updated page assertions, public HTTP transport fixtures, selection/retry/cancellation tests, and DOM APIs required by real Select interactions.

No dependencies or environment variables were added. All project imports use `@/`.

## Verification

- App: `npm.cmd test` — 47 passing tests, including existing auth/guard coverage, public response validation, request cancellation, loading/empty/error/retry states, dropdown label, initial disabled Start, correct questionnaire UUID route, and model navigation state.
- App: `npm.cmd run lint` and `npm.cmd run build` — pass; build includes TypeScript checking. Vite still warns about the main JavaScript chunk exceeding 500 kB (approximately 723 kB).
- API: `npm.cmd test -- --runInBand` — 8 passing unit tests.
- API: `npm.cmd run test:e2e -- --runInBand` — 10 passing tests, including real PostgreSQL publication fixtures and existing auth integration tests. The empty-response HTTP test uses a mocked Prisma result; publication eligibility is checked with real database rows. Test fixtures are removed afterward.
- API: `npm.cmd run typecheck` and `npm.cmd run build` — pass.
- API: `npx.cmd eslint "{src,test}/**/*.ts" --ignore-pattern "src/generated/**"` — no errors; one existing no-floating-promises warning in `src/main.ts`. New and modified API files lint cleanly.

PostgreSQL was started using `docker compose up -d postgres` for integration tests. Browser visual inspection could not run because the browser access host was unavailable. Light/Dark/System appearance, mobile/tablet overflow, and keyboard interaction should still be checked in a real browser; the DOM tests exercise the real Select component but do not provide visual layout verification.

The pre-existing API process on port 3001 returned 404 for this new endpoint during live HTTP checking. Restart that process using `npm.cmd run start:dev` from `api/` to load CalculatorsModule. The feature's HTTP integration tests pass on freshly bootstrapped Nest/Fastify applications.
