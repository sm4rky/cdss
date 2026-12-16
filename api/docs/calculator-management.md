# Calculator management REST API

Base URL: `http://127.0.0.1:3001/api/v1`.
Every management route requires `Authorization: Bearer <Cognito access token>`.
The verified subject must already have a database User with role CLINICIAN.
`/auth/ensure` keeps its existing behavior; it does not grant CLINICIAN.
Audit actors are database User IDs, never token subjects or request fields.

## Endpoint reference

`C = /calculators/:calculatorId`, `V = C/versions/:calculatorVersionId`,
`M = V/models/:modelVersionId`. All path IDs are UUIDs, not version numbers.

<table>
<thead><tr><th>Method</th><th>Path</th><th>Request</th><th>Response</th></tr></thead>
<tbody>
<tr><td>GET</td><td>/calculators/public</td><td>Anonymous</td><td>Existing public array, unchanged</td></tr>
<tr><td>GET</td><td>/calculators</td><td>—</td><td>Paginated calculator response with counts</td></tr>
<tr><td>POST</td><td>/calculators</td><td>{ name }</td><td>CalculatorResponseDto (201)</td></tr>
<tr><td>GET</td><td>C</td><td>—</td><td>CalculatorResponseDto, including versions</td></tr>
<tr><td>PATCH</td><td>C</td><td>{ name }</td><td>CalculatorResponseDto</td></tr>
<tr><td>POST</td><td>C/versions</td><td>{ sourceVersionId? }</td><td>QuestionnaireResponseDto (201)</td></tr>
<tr><td>GET</td><td>V</td><td>—</td><td>QuestionnaireResponseDto</td></tr>
<tr><td>PUT</td><td>V/questionnaire</td><td>{ questions, decisionOptions }</td><td>QuestionnaireResponseDto</td></tr>
<tr><td>POST</td><td>V/confirm</td><td>—</td><td>QuestionnaireResponseDto (200)</td></tr>
<tr><td>POST</td><td>V/models</td><td>{ sourceModelVersionId? }</td><td>ModelResponseDto (201)</td></tr>
<tr><td>GET</td><td>M</td><td>—</td><td>ModelResponseDto</td></tr>
<tr><td>PUT</td><td>M/scoring</td><td>{ questionRules, decisionRules }</td><td>ModelResponseDto</td></tr>
<tr><td>POST</td><td>M/confirm</td><td>—</td><td>ModelResponseDto (200)</td></tr>
<tr><td>PUT</td><td>C/publication</td><td>{ modelVersionId: UUID | null }</td><td>CalculatorResponseDto with current publication</td></tr>
</tbody>
</table>

All other successful updates/reads return 200. Error statuses: 401 missing/invalid
token; 403 missing/non-CLINICIAN account; 404 record outside the URL tree;
400 invalid payload/configuration; 409 immutable/not-ready source or concurrent
write retry budget exhausted. Domain 400 responses contain `field` and `message`;
DTO validation errors identify nested paths in the message array.

## Calculator list query

`GET /api/v1/calculators` requires an authenticated CLINICIAN.

Query parameters:

- `page`: integer 1..1000000, default 1.
- `pageSize`: integer 1..100, default 10.
- `publication`: `all` (default), `published`, or `unpublished`.
- `sortBy`: `name` (default) or `updatedAt`.
- `sortOrder`: `asc` (default) or `desc`.
- `search`: optional calculator name substring, case insensitive, trimmed,
  maximum 200 characters after trimming. Empty search means no name filter.
  Percent, underscore and backslash are searched literally.

Example: `/api/v1/calculators?page=1&pageSize=10&publication=published&search=stroke`.

The response retains `items`, `total`, `page`, `pageSize`, `totalPages` and adds
`counts: { all, published, unpublished }`.

`counts` uses the name search only; it is independent of the publication tab and
page. `total` uses both name search and the selected publication filter, so it
controls pagination of that tab. The UI should display counts.all for All,
counts.published for Published, counts.unpublished for Not published.

A calculator is published when publicModelVersionId is non-null. Existing publish
validation still requires a READY model and questionnaire. Rows retain their
publication/version summary. Sorting uses the selected field and direction,
then UUID ascending as a tie-breaker for stable paging. For recently updated
calculators first, use `sortBy=updatedAt&sortOrder=desc`.
Counts and rows are read in one RepeatableRead transaction.

No matches return empty items, zero counts and zero totalPages. An out-of-range
page returns empty items while retaining the actual counts/total. Invalid query
values return 400. The public list is unchanged.

### Questionnaire versions

GET /api/v1/calculators/:calculatorId returns calculator details with the complete versions array, ordered by version ascending. There is no pagination for versions and no separate GET /versions endpoint. An empty calculator has versions: []; a missing calculator returns 404. POST /calculators/:calculatorId/versions still creates a draft.

## Payload and response conventions

- Names, prompts and labels are trimmed and cannot be blank. Unknown payload fields
  are rejected by the existing global ValidationPipe.
- Questionnaire question: `{ id?, prompt, type, position, options }`.
  Each option and decision: `{ id?, label, position }`.
- `PUT questionnaire` is a complete replacement. Send existing IDs to preserve rows;
  omit ID for new rows; omitted rows are removed in FK dependency order.
  IDs cannot move between questions or questionnaire versions.
- `PUT scoring` is a complete replacement. Question rule:
  `{ questionId, weight, scoringMethod, optionRules: [{ questionOptionId, weight }] }`.
  Decision rule: `{ decisionOptionId, minScore }`.
- Decimal request and response values are strings. Question weights: 0..100,
  at most 2 fractional digits. Option weights: 0..100, at most 2 fractional digits. Thresholds: 0..100, at most 4 fractional digits.
  Excess scale is rejected before persistence. Responses use canonical Decimal
  strings, e.g. `"100.00"` becomes `"100"`.
- Questions, options, decisions and corresponding scoring rules are returned by
  position; versions by version number. Positions must be contiguous from 1 at
  questionnaire confirmation. Selection questions require at least two options;
  YES_NO and NUMBER require no options.
- Drafts can be incomplete. Model confirmation requires every rule, exactly 100
  total question weight, compatible methods and ordered thresholds starting at 0.
  SINGLE_SELECT uses SINGLE_OPTION; MULTI_SELECT uses SUM_SELECTED or ANY_SELECTED;
  YES_NO uses YES_NO. Weighted methods require every option weight and exactly 100% total
  option weight per question. YES_NO/ANY_SELECTED do not accept option weights on confirmation.
  NUMBER drafts are allowed; model confirmation reports that scoring is unsupported.
- READY content is immutable. Confirm is idempotent and does not publish.
  Clone only a READY questionnaire or a MANUAL READY model in the same scope.
  Model clones retain question/option references and record parentModelId;
  questionnaire clones receive fresh question/option/decision IDs and no models.
- `publication` is null or `{ modelVersionId, modelVersion, calculatorVersionId,
  version }`, where `version` is the questionnaire version number. Publication
  changes only the Calculator pointer/audit. Public listing still returns exactly
  `{ id, name, calculatorVersionId, version, modelVersionId }`.
- Writes use PostgreSQL Serializable transactions, with five attempts for Prisma
  P2034/P2002 conflicts. Status checks, MAX(version)+1 allocation, validation,
  content writes and parent audit updates happen in the same transaction.

## Runnable PowerShell request sequence

Start the API with its existing environment. Paste this sequence in PowerShell
with a valid access token for a database CLINICIAN account. It creates synthetic
configuration and leaves it unpublished at the end. Remove the last PUT if you
want to keep the example published.

```powershell
$base = 'http://127.0.0.1:3001/api/v1'
$headers = @{ Authorization = "Bearer $env:IBCS_ACCESS_TOKEN" }
function Invoke-CalculatorApi($method, $path, $body = $null) {
    $args = @{ Method = $method; Uri = "$base$path"; Headers = $headers }
    if ($null -ne $body) {
        $args.ContentType = 'application/json'
        $args.Body = ConvertTo-Json -InputObject $body -Depth 20 -Compress
    }
    Invoke-RestMethod @args
}

$c = Invoke-CalculatorApi POST '/calculators' @{ name = 'Synthetic demo' }
$cp = "/calculators/$($c.id)"
$v = Invoke-CalculatorApi POST "$cp/versions" @{}
$vp = "$cp/versions/$($v.id)"
$v = Invoke-CalculatorApi PUT "$vp/questionnaire" @{
    questions = @(@{
        prompt = 'Synthetic yes/no?'; type = 'YES_NO'; position = 1; options = @()
    })
    decisionOptions = @(
        @{ label = 'Synthetic low'; position = 1 },
        @{ label = 'Synthetic high'; position = 2 }
    )
}
$v = Invoke-CalculatorApi POST "$vp/confirm"
$m = Invoke-CalculatorApi POST "$vp/models" @{}
$mp = "$vp/models/$($m.id)"
$m = Invoke-CalculatorApi PUT "$mp/scoring" @{
    questionRules = @(@{
        questionId = $v.questions[0].id; weight = '100'
        scoringMethod = 'YES_NO'; optionRules = @()
    })
    decisionRules = @(
        @{ decisionOptionId = $v.decisionOptions[0].id; minScore = '0' },
        @{ decisionOptionId = $v.decisionOptions[1].id; minScore = '50' }
    )
}
$m = Invoke-CalculatorApi POST "$mp/confirm"
Invoke-CalculatorApi PUT "$cp/publication" @{ modelVersionId = $m.id }
Invoke-RestMethod "$base/calculators/public" | Where-Object id -EQ $c.id
Invoke-CalculatorApi PUT "$cp/publication" @{ modelVersionId = $null }
```

## Verification

Run from `api/` against a migrated local development/test PostgreSQL database:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test -- --runInBand
npm.cmd run test:e2e -- --runInBand
npx.cmd prisma migrate status --config prisma7.config.ts
node prisma/tests/constraints.cjs
```

The management e2e tests mock Cognito only. They exercise real HTTP validation,
guards, Prisma writes, concurrent version allocation, and concurrent save/confirm.
All synthetic rows are scoped to unique test actors and explicitly removed after
the suite, without deleting existing application rows. The constraint suite uses
rollback-only fixtures. No reset, db push, schema changes or seed is needed.

Verified locally on 2026-12-08: typecheck and build passed; 8 unit tests (2 suites)
and 21 e2e tests (4 suites) passed; 117 PostgreSQL constraint checks passed.
Migration status reported the existing schema up to date. E2e output includes
Node VM Modules experimental and pg client.query deprecation warnings; no test
failures. The public response contract and existing auth/ensure tests passed.

Changed files:

- src/auth/clinician.guard.ts
- src/auth/auth.module.ts
- src/calculators/calculator-management.controller.ts
- src/calculators/calculator-management.service.ts
- src/calculators/management.dto.ts
- src/calculators/management-response.dto.ts
- src/calculators/calculators.module.ts
- test/calculator-management.e2e-spec.ts
- test/public-calculators-empty.e2e-spec.ts
- docs/calculator-management.md
