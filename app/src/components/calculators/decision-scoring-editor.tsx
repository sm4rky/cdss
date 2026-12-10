import { DecisionThresholdTable } from '@/components/calculators/decision-threshold-table';
import { useState } from 'react';
import type { Questionnaire } from '@/schemas/calculator-management.schema';
import type { ScoringValues } from '@/components/calculators/model-scoring-form';
import {
  SCORE_MAX,
  thresholdErrors,
  thresholdText,
  thresholdUnits,
} from '@/components/calculators/decision-thresholds';
import { DecisionThresholdSlider } from '@/components/calculators/decision-threshold-slider';
import { Button } from '@/components/ui/button';

export function DecisionScoringEditor({
  decisions,
  values,
  baseline,
  errors,
  busy,
  onChange,
}: {
  decisions: Questionnaire['decisionOptions'];
  values: ScoringValues['decisions'];
  baseline: ScoringValues['decisions'];
  errors: Record<string, string>;
  busy: boolean;
  onChange: (values: ScoringValues['decisions']) => void;
}) {
  const ordered = [...decisions].sort((a, b) => a.position - b.position);
  const rows = ordered.map((decision) =>
    values.find((row) => row.id === decision.id)!,
  );
  const [snapshot, setSnapshot] = useState(() => ({
    source: values,
    units: Object.keys(thresholdErrors(rows)).length
      ? rows.map((_, index) => (index === 0 ? 0 : null))
      : rows.map((row) => thresholdUnits(row.minScore)),
  }));
  // Keep the last valid slider configuration while raw inputs are invalid.
  let units = snapshot.units;
  if (snapshot.source !== values) {
    if (!Object.keys(thresholdErrors(rows)).length)
      units = rows.map((row) => thresholdUnits(row.minScore));
    setSnapshot({ source: values, units });
  }
  function update(id: string, minScore: string) {
    onChange(values.map((row) => (row.id === id ? { ...row, minScore } : row)));
  }
  return (
    <section aria-labelledby="edit-model-decisions-heading">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <h2
          id="edit-model-decisions-heading"
          className="text-base font-semibold"
        >
          Decision thresholds{' '}
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            ({rows.length})
          </span>
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy || !rows.length}
            className="h-auto min-h-10 px-4 py-2"
            onClick={() =>
              onChange(
                rows.map((row, index) => ({
                  ...row,
                  minScore: thresholdText(
                    Math.round((index * SCORE_MAX) / rows.length),
                  ),
                })),
              )
            }
          >
            Equal thresholds
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            className="h-auto min-h-10 px-4 py-2"
            onClick={() =>
              onChange(
                baseline.map((row, index) => ({
                  ...row,
                  minScore: index === 0 ? '0' : row.minScore,
                })),
              )
            }
          >
            Reset thresholds
          </Button>
        </div>
      </div>
      {!!rows.length && (
        <DecisionThresholdSlider
          decisions={ordered}
          units={units}
          disabled={busy}
          onChange={(id, value) => update(id, thresholdText(value))}
        />
      )}
      <DecisionThresholdTable
        decisions={ordered}
        rows={rows}
        units={units}
        errors={errors}
        onChange={update}
      />
    </section>
  );
}
