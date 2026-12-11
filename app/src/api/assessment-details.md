# Assessment details

`/assessments/:id` is a clinician-only review page. It reuses `useAssessment`,
`getAssessment` and the existing account-scoped TanStack Query keys. Invalid IDs
never request protected data. No preview, recalculation, or current-publication
lookup is involved.

The page follows the existing detail-page layout: 1440px maximum width, shared
line tabs, semantic theme colors, flat sections and subtle dividing rules. The
score retains up to four decimal places from the saved response. The Overview
contains the saved decision, timestamp, submitter, Your feedback and links
to the original calculator/questionnaire/model. Anonymous submitters stay blank.

Answers uses the original questionnaire embedded in the detail response. Questions
and options are ordered by position, and saved values are matched by ID. `false`
displays No, a missing answer displays Not answered, and an explicitly empty
multi-select displays None selected. Incompatible saved values display Answer
unavailable instead of being inferred from a different question or option.

Feedback shows aggregate counts by the original decision options and reuses
`ClinicalFeedbackSection` for the current clinician's existing PUT upsert flow. Options remain visible with
the saved selection preselected, and Save changes is disabled until it changes.
There is no submitted-status screen or Edit feedback gate.
It does not invent a reviewer list or add feedback deletion. Existing mutations
invalidate detail/history/statistics for the initiating account.

Loading uses Skeleton; invalid IDs, missing records, access failures and temporary
request failures have safe messages. Only transient failures offer Retry. Answers follow the Model details Question scoring list layout: ordinal, prompt/type,
and answer value. Your feedback appears first, with the purpose description and always-visible
options. Feedback summary follows below a divider as a two-column decision/count
table. It displays all decision rows from the complete aggregate response without
pagination, extra requests or fabricated individual reviewer records. Mobile has a back link;
desktop has a breadcrumb to assessment history.

The page coordinates route parameters, loading/errors and tabs. Overview markup
lives in `components/assessments/assessment-overview.tsx`, matching the existing
ModelOverview convention. `clinical-feedback-section.tsx` handles access/loading
states, `clinical-feedback-form.tsx` owns selection and saving, and
`feedback-sign-in.tsx` handles the shared sign-in action.

Files: `pages/assessment-details-page.tsx`,
`components/assessments/assessment-answers.tsx`,
`components/assessments/assessment-feedback-summary.tsx`, and
`tests/routing.test.mjs`. No dependencies, API or database changes.

Validation covers exact stored results, original-version links, answer ordering,
false/skipped/empty values, blank anonymous submitters, feedback writes, safe
401/403/404/503 states, retries, invalid IDs and loading. Chrome visual review used
the existing Dark theme on mobile 440px and desktop, with read-only live data.

Design workflow: Unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)),
CC BY 4.0. Direction: clinical review, calm and precise; existing CDSS neutrals,
Geist and Medical Blue; the saved score/decision carry hierarchy, original version
links and ordered answer rows provide the product-specific detail.
