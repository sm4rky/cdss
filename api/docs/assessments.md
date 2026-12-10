# Assessments & Feedback frontend contract

All endpoints use `/api/v1`. Only backend files are changed.

## Execution (optional bearer authentication)

- `GET /calculators/:calculatorId/assessment-form` — always returns the current public model's form; no model selection query parameter.
- `POST /calculators/:calculatorId/assessments/preview` → 200; no persisted rows.
- `POST /calculators/:calculatorId/assessments` → 201.

No token means guest access to the current public model only. A supplied token is always verified. Authenticated users can select any READY model with a READY questionnaire in the calculator. An authenticated user without an IBCS account receives 409 `USER_NOT_INITIALIZED`; call the existing `/auth/ensure`, then retry. A guest sending a model that is no longer public receives 409 `MODEL_VERSION_CHANGED`; reload the form. Never substitute a newer model for old answers.

Form example (IDs abbreviated here; actual IDs are UUIDs):

```json
{
  "calculatorId": "calculator-uuid",
  "calculatorName": "Example",
  "calculatorVersionId": "questionnaire-uuid",
  "modelVersionId": "model-uuid",
  "questions": [{ "id": "question-uuid", "prompt": "Present?", "type": "YES_NO", "position": 1, "options": [] }]
}
```

Preview and submit use exactly the same request:

```json
{
  "modelVersionId": "model-uuid",
  "answers": [
    { "questionId": "yes-no-question-uuid", "value": false },
    { "questionId": "single-question-uuid", "value": "option-uuid" },
    { "questionId": "multi-question-uuid", "value": ["option-a-uuid", "option-b-uuid"] }
  ]
}
```

Skip a question by omitting it. Empty multi-selection is allowed. Unknown/duplicate question or option IDs and incompatible value types return 400. Client-supplied score, decision, identity and role fields are rejected. Invalid model configuration returns 500 `MODEL_CONFIGURATION_ERROR` with a diagnostic message; no assessment is saved.

Preview response:

```json
{
  "calculatorId": "calculator-uuid",
  "calculatorVersionId": "questionnaire-uuid",
  "modelVersionId": "model-uuid",
  "score": "33.3333",
  "decision": { "id": "decision-uuid", "label": "Example decision" }
}
```

Submit adds `id` and `createdAt` (ISO UTC timestamp). Scores are decimal strings, rounded once to four decimal places before threshold selection and persistence. Trailing zeroes are not required (`"0"`, `"25"`).

## Clinician history and feedback

All remaining routes require a bearer token and an IBCS CLINICIAN account.

- `GET /assessments`: `{ items, total, page, pageSize, totalPages }`.
- `GET /assessments/stats`: totals and daily counts (see below).
- `GET /assessments/:assessmentId`: saved score, decisionOption, answers, original modelVersion and calculatorVersion with ordered questions/options/decisionOptions; `hasFeedback`, `feedbackSummary: [{ decisionOptionId, count }]`, and `myFeedback` (object or null).
- `PUT /assessments/:assessmentId/feedback/me`: `{ "decisionOptionId": "decision-uuid" }`; returns current feedback `{ id, assessmentId, reviewerId, decisionOptionId, createdAt, updatedAt }`. Concurrent/repeated requests use the unique assessment/reviewer key.

Missing assessments return 404. Feedback decisions must belong to the original questionnaire; mismatch returns 400. Feedback never alters the saved assessment score/decision.

History query parameters:

- `page` (default 1), `pageSize` (default 10, maximum 100).
- `search`: exact assessment UUID, otherwise case-insensitive calculator name substring, trimmed; maximum 200 characters.
- `calculatorId`, `calculatorVersionId`, `modelVersionId`, `decisionOptionId`: UUID filters, combined with AND.
- `from`, `to`: real UTC dates `YYYY-MM-DD`, inclusive. Reversed ranges return 400.
- `hasFeedback`: literal `true` or `false`; omission includes both.
- `sortBy`: `createdAt` (default) or `score`; `sortDirection`: `desc` (default) or `asc`. ID ascending breaks ties.

Each history item has `id`, `createdAt`, string `score`, `decisionOption: { id, label }`, `modelVersion: { id, version, calculatorVersion: { id, version, calculator: { id, name } } }`, and boolean `hasFeedback`. Answers and feedback lists are not loaded.

Stats query parameters: `calculatorId`, `calculatorVersionId`, `modelVersionId`, `from`, `to`, combined with AND. Example:

```json
{
  "totalSubmitted": 2,
  "totalWithFeedback": 1,
  "days": [
    { "date": "2026-01-01", "submitted": 2, "withFeedback": 1 },
    { "date": "2026-01-02", "submitted": 0, "withFeedback": 0 }
  ]
}
```

Days are ascending and zero-filled. Without date bounds, the first/last matching submission dates bound the series; no matches yields an empty series unless both bounds are supplied. A reviewed assessment counts once, on its submission day, regardless of reviewer count or feedback date.

## Database migration

`20261210000000_assessment_history` adds `(created_at, id)` for global chronological pagination/date ranges and `(score, id)` for score pagination. Existing `(model_version_id, created_at)` supports model-scoped history; feedback's existing `(assessment_id, reviewer_id)` unique index supports EXISTS/count queries. No boolean column, reset or data rewrite is needed. Apply using `npx prisma migrate deploy --config prisma7.config.ts` in the normal deployment flow.
