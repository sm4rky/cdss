# Assessment statistics

`AssessmentStatistics` is a route-independent clinician component with optional
`calculatorId`, `calculatorVersionId`, and `modelVersionId` string props. Omit all
three for global statistics. Provided scopes combine according to the existing
API contract. Its chart section contains week navigation, three metrics, one stacked bar chart
and its two-item legend, followed by a scoped assessment history table.

```tsx
<AssessmentStatistics calculatorId={calculator.id} />
<AssessmentStatistics calculatorVersionId={questionnaire.id} />
<AssessmentStatistics modelVersionId={model.id} />
<AssessmentStatistics />
```

## Data and dates

Reuses `getAssessmentStats`, `statsSchema`, `assessmentStatsQuerySchema`,
`useAssessmentStats`, and `assessmentKeys.stats`; no new transport or endpoint.
GET `/api/v1/assessments/stats` remains clinician-only. Query keys include the
authenticated subject, every scope, and inclusive `from`/`to` dates. A one-minute
freshness window avoids duplicate reads when returning to a recently fetched
week. Existing submit/feedback mutations still invalidate statistics. AbortSignal
and separate keys prevent a late response from replacing another week or scope.

The backend groups submission timestamps by UTC calendar day, so both the current
week and displayed dates use UTC. Requests contain Monday through Sunday as
`YYYY-MM-DD`, with both dates included. Native UTC calendar setters shift dates;
no local-to-UTC conversion or fixed-duration local-day arithmetic is used. Week
selection is local React state, resets when scope props change, and cannot move
beyond the current UTC week. No date library is needed for these operations.

Response fields are `totalSubmitted`, `totalWithFeedback`, and daily `submitted`
and `withFeedback`. Seven chart rows are constructed for every week, filling
omitted dates with zero. Each row stacks `withFeedback` and
`submitted - withFeedback`, never total plus feedback. Future dates retain their
axis labels and zero-height bars. Positive counts on future dates or dates outside
the requested week are treated as invalid data.

The schema rejects invalid dates, duplicate days, fractional/negative counts,
feedback greater than submissions, and totals inconsistent with the daily rows.
Invalid responses and request errors show the same compact Retry state, never a
successful zero week. Coverage is assessments with feedback divided by total,
formatted with at most one decimal; zero assessments displays an em dash.

## Rendering and integration

- Calculator details: Statistics tab, calculator scope.
- Questionnaire version: Statistics tab, version scope, Ready only.
- Model version: Statistics tab, model scope, Ready only.
- Assessment history: ready for future embedding; not added to the table page.

Statistics mounts and fetches only when its tab is opened.
The history table reuses `AssessmentHistoryTable` from the main history page.
Its date range follows week navigation, resets pagination to page 1, and preserves
editable filters. Calculator scope permits questionnaire/model filters; version
scope permits model filters; model scope hides both. Only Ready options are shown.
Feedback and decision filters remain available. The filter options API accepts
`fixed` constraints and per-field visibility flags in `fields`. Clear/Reset cannot
remove fixed context or week boundaries. Calculator options are not fetched when
the calculator filter is hidden.

Draft questionnaires/models cannot have assessments, so their detail pages do not
mount statistics. Lists do not create statistics requests per row.

Installed Recharts 3.8 and generated `components/ui/chart.tsx` with the project's
Base Nova shadcn configuration, using the official
[shadcn Chart](https://ui.shadcn.com/docs/components/base/chart) setup. Existing
Button and Skeleton components are reused. Two primary-blue shades follow the
current theme, with the lighter shade mixed in Oklab to preserve the blue hue.
The statistics section has no outer card border, rounded frame, or inset padding.
A top divider with 16px spacing separates the history section, matching the
Overview Name/Publication sections. There are no metric cards or chart animations. Bar tops round correctly
when either segment is zero. Total labels hide on narrow screens; all seven
weekday/date labels and both legend entries remain present.

Recharts accessibility support and a visually hidden seven-row data table expose
the counts to keyboard and assistive technology users. The normal chart tooltip
contains full date, total, with-feedback and without-feedback counts. Loading and
error states retain the chart's dimensions. Design workflow: Unslop by Damir
Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0; existing CDSS typography,
neutrals, controls and Medical Blue remain the design direction.

## Files and checks

New files: `components/assessments/assessment-statistics.tsx`,
`components/ui/chart.tsx`, `lib/assessment-statistics.ts`,
`tests/assessment-statistics.test.mjs`, and this document.

Modified: the three detail pages, `hooks/use-assessments.ts`,
`schemas/assessment.schema.ts`, `tests/routing.test.mjs`, `package.json`,
and `package-lock.json`. Shared table/filter files and the history page also
reuse the same components. Backend and database are unchanged.

Tests cover UTC/DST/month/year/leap boundaries, seven-day transforms, coverage,
invalid counts/dates, request scopes, authorization, independent week caching,
scope reset, canceled/late responses, loading/error/retry/empty states, and page
integration. Chrome review used live data (four assessments on December 10, 2026),
desktop Light and a 440px mobile viewport; the tooltip exposed 4 total, 0 with
feedback, 4 without feedback. The full frontend suite passed 209 tests. Lint and
production build passed; the existing large-bundle warning remains. Direct visual
review of Dark is pending permission to temporarily change the persisted theme.

Overflow fix: the screen-reader data table is enclosed in a one-pixel clipped
`sr-only` wrapper, rather than putting those rules directly on a table whose
intrinsic column widths can expand the page. Statistics tab panels permit
shrinking, long tables scroll inside their own wrapper, and narrow tab headers
scroll locally. The latest native Chrome window could not be captured by the UI
tool, so visual re-verification of this overflow fix is still outstanding.
