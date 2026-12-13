# Offline ordinal training core (step 1)

This core consumes a frozen, already labelled and split dataset. It has no DB,
HTTP, RabbitMQ, TrainingModule, SSE or UI dependency. The existing
`python -m cdss_worker` messaging entry point is unchanged.

From `worker/` (Python 3.12, dependencies from `uv.lock`):

```powershell
uv sync --locked
uv run --locked python -m cdss_worker.training tests/fixtures/ordinal.json --output result.json
uv run --locked pytest
uv run --locked ruff check .
uv run --locked ruff format --check .
```

Without `--output`, the CLI writes JSON to stdout. Invalid input produces
`{"error":{"code":"TRAINING_INPUT_ERROR","message":"..."}}` on stderr and exit
code 2. No environment settings or broker credentials are needed.

Python integration for a future worker handler:

```python
from cdss_worker.training import TrainingInputError, train

result = train(payload)  # dict -> JSON-compatible dict; does not mutate payload
proposed_formula = result["proposedFormula"]
report = result["report"]
```

Invalid payloads raise `TrainingInputError`. Filtering assessments, aggregating
feedback (including clinician majority votes), assigning labels and creating
splits belong to future NestJS dataset preparation. Feedback labels are clinician
reference labels, not established clinical ground truth. The synthetic fixture
and its metrics verify implementation only; they provide no clinical evidence.

## Input contract

The complete runnable input is [tests/fixtures/ordinal.json](tests/fixtures/ordinal.json).
All IDs are UUID strings. Field names below are literal; `formula` deliberately
uses NestJS `ScoringDto` names (`optionRules`, rather than execution model relation
name `optionScoringRules`). Decimal values are **strings**.

| Field | Required contents |
| --- | --- |
| `questionnaireVersionId` | Must equal `baseModel.calculatorVersionId` |
| `baseModel.modelVersionId` | Original model version UUID |
| `baseModel.calculatorVersionId` | Questionnaire version UUID |
| `baseModel.questions` | Nonempty array of `{id, type, options: [{id}]}` |
| `baseModel.decisionOptions` | At least two `{id, position}`; optional label is ignored |
| `baseModel.formula.questionRules` | Exactly one `{questionId, weight, scoringMethod, optionRules}` per question |
| `optionRules` | `{questionOptionId, weight}` for every option used by weighted methods; otherwise `[]` |
| `baseModel.formula.decisionRules` | Exactly one `{decisionOptionId, minScore}` per decision |
| `ordinal.businessOrderConfirmed` | Must be boolean `true`; caller explicitly confirms clinical/business meaning of the order |
| `ordinal.decisionOptionIds` | Complete decision IDs in ascending model `position`, exact match required |
| `samples` | Array of `{assessmentId, answers, labelDecisionOptionId, split}` |

`position` must be a distinct nonnegative integer; gaps are allowed. The ordinal
error counts ranks in the declared order, not numeric position gaps. Every split
`TRAIN`, `VALIDATION`, `TEST` must be nonempty. Missing individual classes in a
split are allowed and reported as count zero. Duplicate assessment IDs anywhere
(including across splits) are rejected. Foreign/duplicate rules, questions,
option IDs, labels, invalid precision and invalid scoring configurations are rejected.

Answers follow NestJS `AnswerDto`, e.g. this sample is present in the fixture:

```json
{
  "assessmentId": "00000000-0000-4000-8000-0000000000c9",
  "answers": [
    {"questionId": "00000000-0000-4000-8000-000000000001", "value": true}
  ],
  "labelDecisionOptionId": "00000000-0000-4000-8000-000000000064",
  "split": "TRAIN"
}
```

`YES_NO` uses boolean values, `SINGLE_SELECT` uses one option UUID string, and
`MULTI_SELECT` uses an array of unique in-scope option UUIDs (including `[]`).
Omitted questions contribute zero, without redistributing question weight.
`NUMBER` is rejected, even if omitted in every sample.

## Scoring and optimization

Source of truth reviewed:

- `api/src/assessments/scoring.ts` and `assessment.dto.ts` for answers/scoring.
- `api/src/calculators/management.dto.ts` and
  `calculator-management.service.ts` (`saveScoring`/`validateModel`) for validation.
- `api/prisma/schema.prisma` for stored precision.

The real scorer uses Decimal precision 20 and ROUND_HALF_UP, matching Prisma's
Decimal.js defaults. YES_NO and ANY_SELECTED contribute either zero or full
question weight. SINGLE_OPTION divides selected weight by the actual maximum
option weight (including tied maxima); SUM_SELECTED divides by the option weight
sum. It rounds the total to four decimal places **before** threshold comparisons.
The eligible decision with highest position wins, including equal thresholds.

Every candidate starts from the original model, with all parameter groups free:

- Question weights: nonnegative unit simplex during fitting, exported to 0..100
  with two decimal places and sum exactly 100.00.
- Weighted options only: each question's option ratios live on a unit simplex.
  This removes the arbitrary multiplicative scale for both scoring methods and
  keeps denominators positive. SINGLE_OPTION still divides by `max`, not sum.
  Export uses six decimal places, with total exactly 1.000000 per weighted question.
- Thresholds: first fixed at zero; others in 0..100, nondecreasing, duplicates
  allowed; exported to four decimal places.

For each of K-1 ordinal boundaries j, TRAIN label rank y defines side
`s = +1 if y >= j else -1`. With score and threshold divided by 100, fit loss is
the mean `logaddexp(0, -s * (score - threshold[j]) / 0.05)`, plus regularization.
The temperature is fixed at five score points. This boundary loss is smooth;
the exact SINGLE_OPTION maximum makes the composite objective piecewise smooth
at option ties. SLSQP uses numerical derivatives, retaining the actual max; it
does not replace it with a softmax approximation. Tests cover tied maxima and
perturbations on both sides. Reports list tied maxima for baseline and candidates.
There is no global optimum claim.

Regularization is mean squared displacement from the original, first averaged
within each of the three unit-scale groups (question weights, all option ratios,
free thresholds), then averaged across groups present. Thus parameter count and
the 0..100 versus option raw weight scales do not dominate the penalty.
Fixed penalties `0.01`, `0.1`, `1.0` explore weak/moderate/strong retention;
they are engineering defaults, not clinically calibrated hyperparameters.
Each SLSQP run has at most 200 iterations and `ftol=1e-9`, with identical initial
parameters and no random starts or TEST-dependent configuration.

Fit scores are floating point and unrounded. Successful solver output is checked
for bound and constraint residuals, then serialized to backend precision.
Largest remainder apportionment (stable rule/option order for ties) preserves the
exact question total and option simplex totals. Thresholds use ROUND_HALF_UP.
The resulting formula is validated again and evaluated with the real Decimal
scorer. Nonconvergence and invalid candidates are reported and excluded.

VALIDATION selects only candidates with strictly smaller mean absolute ordinal
error than baseline. Candidate ties prefer higher accuracy, then lower normalized
displacement; a remaining exact tie uses the lower fixed penalty deterministically.
Baseline is retained if no eligible candidate improves. TEST never enters fitting,
selection or penalty tuning. Only after formula selection are both baseline and
selected model evaluated on that same TEST. TRAIN metrics in the report are
descriptive, not selection criteria.

## Output contract

The top-level object has exactly `proposedFormula` and `report`.
`proposedFormula` contains full `questionRules` and `decisionRules` in the
`ScoringDto` shape above. It preserves question/decision/option IDs and scoring
methods; every decimal is a string. NestJS can reconstruct the formula without
using solver vectors or report data. When baseline is retained, its formula is
returned unchanged (including original option weight representation).

The checked-in [example-result.json](tests/fixtures/example-result.json) is the
actual CLI result for the synthetic fixture. Its report includes:

- `selection`: `CANDIDATE_SELECTED` or `BASELINE_RETAINED`, `reason`, and nullable
  `selectedPenalty`, with base model and questionnaire version IDs.
- `sampleCounts`: totals and counts for every decision in every split.
- `baseline` and `selected`: per-split accuracy, mean absolute ordinal error and
  confusion matrix. Matrices have reference label rows and prediction columns,
  in `ordinalDecisionOptionIds` order (also explicit in `confusionMatrixAxes`).
- `parameterChanges`: IDs, parameter name, original/exported decimal values;
  `normalizedMovement` measures ratio displacement, so raw option rescaling alone
  does not count as movement.
- `solver`: method, iteration limit, temperature, one diagnostic per fixed penalty
  (success, status, message, iterations, fitLoss, validity/rejection, validation
  metrics and displacement where valid). Fit loss includes regularization and is
  distinct from actual decision metrics.
- `singleOptionMaxTies` and the clinician reference-label qualification.

Example-result values can vary slightly with SciPy/platform numerical details;
regenerate with the offline command above. The contract and constraints remain
the same. It is not a model-quality benchmark.

## Verification

`tests/test_training.py` covers actual NestJS scorer parity, all four methods,
half-up threshold boundaries, equal thresholds, skipped answers, tied maxima,
serialization constraints, input rejection, candidate selection, baseline
retention, failed/invalid solver diagnostics and TEST label isolation.
`tests/nest_scoring.cjs` transpiles and executes the repository's actual
`scoring.ts` in memory, injecting the installed Prisma Decimal runtime. Install
`api/node_modules` and Node for that parity test; no API build, DB or service is
required. The Python core and offline command do not require Node.
