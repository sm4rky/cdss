import type { Questionnaire } from '@/schemas/calculator-management.schema';
import type { DecisionThreshold } from '@/components/calculators/decision-thresholds';
import {
  decisionColor,
  scoreRange,
} from '@/components/calculators/decision-thresholds';
import { FieldError } from '@/components/shared/field-error';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export function DecisionThresholdTable({
  decisions,
  rows,
  units,
  errors,
  onChange,
}: {
  decisions: Questionnaire['decisionOptions'];
  rows: DecisionThreshold[];
  units: (number | null)[];
  errors: Record<string, string>;
  onChange: (id: string, minScore: string) => void;
}) {
  return (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead className="w-[42%]">Decision</TableHead>
          <TableHead className="w-[30%] whitespace-normal">
            Minimum score
          </TableHead>
          <TableHead className="w-[28%] whitespace-normal">
            Score range
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => {
          const error = errors[`decisions.${row.id}`];
          return (
            <TableRow key={row.id} className="hover:bg-transparent">
              <TableCell className="py-5 align-top whitespace-normal">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-3 shrink-0 rounded-sm"
                    style={{
                      backgroundColor: decisionColor(index, rows.length),
                    }}
                  />
                  <span className="break-words">{decisions[index].label}</span>
                </div>
              </TableCell>
              <TableCell className="py-4 align-top whitespace-normal">
                {index === 0 ? (
                  <span
                    id={`min-score-${row.id}`}
                    className="flex h-10 items-center tabular-nums"
                    aria-label={`${decisions[index].label} minimum score`}
                  >
                    0
                  </span>
                ) : (
                  <Input
                    id={`min-score-${row.id}`}
                    aria-label={`${decisions[index].label} minimum score`}
                    className="h-10 max-w-36 tabular-nums aria-invalid:text-destructive"
                    inputMode="decimal"
                    autoComplete="off"
                    value={row.minScore}
                    placeholder="0–100"
                    aria-invalid={!!error}
                    aria-describedby={
                      error ? `decision-error-${row.id}` : undefined
                    }
                    onChange={(event) => onChange(row.id, event.target.value)}
                  />
                )}
                <FieldError id={`decision-error-${row.id}`} message={error} />
              </TableCell>
              <TableCell className="py-6 align-top whitespace-normal tabular-nums text-muted-foreground">
                {scoreRange(units, index)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
