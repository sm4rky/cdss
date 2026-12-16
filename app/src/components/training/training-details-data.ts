import type { Questionnaire } from '@/schemas/calculator-management.schema';
import type {
  TrainingRunDetail,
  TrainingSplit,
} from '@/schemas/training.schema';

export const trainingSplits = ['TRAIN', 'VALIDATION', 'TEST'] as const;
export const splitLabels: Record<TrainingSplit, string> = {
  TRAIN: 'Training',
  VALIDATION: 'Validation',
  TEST: 'Testing',
};
export const trainingNumber = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 3,
});
export const trainingTimestamp = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'long',
});
export function decimalText(value: string) {
  return value.includes('.')
    ? value.replace(/0+$/, '').replace(/\.$/, '')
    : value;
}
function decimalUnits(raw: string) {
  if (!/^\d+(\.\d{1,6})?$/.test(raw)) return null;
  const [whole, tail = ''] = raw.split('.');
  return BigInt(whole) * 1_000_000n + BigInt(tail.padEnd(6, '0'));
}
function unitsText(value: bigint) {
  const tail = (value % 1_000_000n)
    .toString()
    .padStart(6, '0')
    .replace(/0+$/, '');
  return `${value / 1_000_000n}${tail ? '.' + tail : ''}`;
}
export function decimalChange(before?: string, after?: string) {
  const a = before === undefined ? null : decimalUnits(before);
  const b = after === undefined ? null : decimalUnits(after);
  if (a === null || b === null)
    return { text: 'Unavailable', direction: 'missing' };
  const delta = b - a;
  return {
    text:
      delta === 0n
        ? 'Unchanged'
        : `${delta > 0n ? '+' : '−'}${unitsText(delta < 0n ? -delta : delta)}`,
    direction: delta === 0n ? 'same' : delta > 0n ? 'increase' : 'decrease',
  };
}
export function decimalTotal(values: (string | undefined)[]) {
  const units = values.map((value) =>
    value === undefined ? null : decimalUnits(value),
  );
  return units.some((value) => value === null)
    ? null
    : unitsText(units.reduce<bigint>((sum, value) => sum + (value ?? 0n), 0n));
}
export function trainingDuration(run: TrainingRunDetail) {
  if (!run.startedAt || !run.finishedAt) return null;
  const elapsed = Date.parse(run.finishedAt) - Date.parse(run.startedAt);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;
  const seconds = Math.floor(elapsed / 1000);
  if (elapsed > 0 && seconds === 0) return '<1s';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
export function decisionLabels(
  questionnaire: Questionnaire | undefined,
  order: string[],
) {
  const labels = new Map(
    questionnaire?.decisionOptions.map((d) => [d.id, d.label]),
  );
  return order.map((id, index) => ({
    id,
    label: labels.get(id) ?? `Unknown decision (${index + 1})`,
  }));
}
export function matrixSummary(matrix: number[][], size: number, total: number) {
  const valid =
    size > 0 &&
    matrix.length === size &&
    matrix.every(
      (row) =>
        row.length === size &&
        row.every((n) => Number.isSafeInteger(n) && n >= 0),
    );
  if (!valid || matrix.flat().reduce((sum, n) => sum + n, 0) !== total)
    return null;
  return {
    max: Math.max(1, ...matrix.flat()),
  };
}
