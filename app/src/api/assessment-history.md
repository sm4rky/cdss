# Assessment history

The clinician history uses the existing calculator table layout, shared controls,
date tooltips and project theme. There is no search control or search parameter.
Design workflow: Unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)),
licensed under CC BY 4.0.

## Query behavior

`assessment-history-query.ts` validates and whitelists URL parameters before
mounting the query. Invalid filters require an explicit reset. Filters, sorting
and pagination are performed by GET `/assessments` through `useAssessments`;
the screen does not sort or slice a downloaded collection.

- The Feedback filter sends omitted, `true`, or `false` for `hasFeedback`.
- Scope filters combine calculator, questionnaire version, model and decision.
  Changing a parent clears dependent draft selections.
- From/to dates are inclusive UTC calendar dates, matching the backend contract.
- Only Submitted (`createdAt`) and Score (`score`) support sorting, using
  `sortDirection`. Defaults are newest first, page 1, ten rows.
- Changing filters, sort or page size resets page to 1. URL navigation preserves
  state, including browser Back. Out-of-range pages offer an explicit recovery.
- Filter edits stay local until Apply. Cancel discards edits; Reset clears draft
  scope/date/feedback selections. Clear filters removes applied scope/date/feedback filters.

Filter options load only when the popover opens. Calculator options use the
existing authenticated management client with infinite pages and Load more;
questionnaire, model and decision options reuse the existing detail hooks.
No first-page-only truncation or token-bearing query keys are introduced.

Rows link to the existing assessment details route and original questionnaire and
model routes. The assessment details route remains the existing placeholder.
Scores retain the server value and use at most one decimal for table display.

## Verification

`assessment-history-query.test.mjs` covers URL validation and serialization.
History cases in `routing.test.mjs` cover transport parameters, cascading options,
pagination, browser Back, cancel/reset, invalid URLs, errors and empty pages.

The ID and Assessment columns are separate. Feedback displays the server feedbackCount; zero leaves the cell empty. The Filter popover applies feedback together with other draft filters.
