export type DecisionThreshold = { id: string; minScore: string };
export const SCORE_MAX = 1_000_000;

// Integer ten-thousandths keep decimal comparisons and grouping exact.
export function thresholdUnits(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const units = Number(whole) * 10_000 + Number(fraction.padEnd(4, '0'));
  return units <= SCORE_MAX ? units : null;
}

export function thresholdText(units: number): string {
  const fraction = String(units % 10_000)
    .padStart(4, '0')
    .replace(/0+$/, '');
  return `${Math.floor(units / 10_000)}${fraction ? `.${fraction}` : ''}`;
}

export function thresholdErrors(rows: DecisionThreshold[], required = false) {
  const errors: Record<string, string> = {};
  const units = rows.map((row) => thresholdUnits(row.minScore));
  rows.forEach((row, index) => {
    const key = `decisions.${row.id}`;
    const value = units[index];
    if (!row.minScore.trim()) {
      if (required) errors[key] = 'Enter a minimum score.';
    } else if (value === null) {
      errors[key] = 'Use 0–100 with up to 4 decimal places.';
    } else if (index === 0 && value !== 0) {
      errors[key] = 'The first minimum score must be 0.';
    } else {
      const previous = units.slice(0, index).findLast((unit) => unit !== null);
      const next = units.slice(index + 1).find((unit) => unit !== null);
      if (previous !== undefined && previous !== null && value < previous)
        errors[key] = `Must be at least ${thresholdText(previous)}.`;
      else if (next !== undefined && next !== null && value > next)
        errors[key] = `Must be at most ${thresholdText(next)}.`;
    }
  });
  return errors;
}

export function thresholdGroups(units: (number | null)[]) {
  const groups: { value: number; indexes: number[] }[] = [];
  units.forEach((value, index) => {
    if (value === null) return;
    const previous = groups.at(-1);
    if (previous?.value === value) previous.indexes.push(index);
    else groups.push({ value, indexes: [index] });
  });
  return groups;
}

export function thresholdDirection(
  indexes: number[],
  index: number,
  units: (number | null)[],
): 'Drag left' | 'Drag right' | null {
  const value = units[index];
  if (index === 0 || value === null) return null;
  const previous = units.slice(0, index).findLast((unit) => unit !== null) ?? 0;
  const next =
    units.slice(index + 1).find((unit) => unit !== null) ?? SCORE_MAX;
  if (index === indexes[0] && value > 0 && previous < value) return 'Drag left';
  if (index === indexes.at(-1) && value < SCORE_MAX && next > value)
    return 'Drag right';
  return null;
}

export function scoreRange(units: (number | null)[], index: number): string {
  const start = units[index];
  const last = index === units.length - 1;
  const end = last ? SCORE_MAX : units[index + 1];
  if (start === null || end === null) return 'Not set';
  if (!last && start === end) return 'Empty range';
  return `[${thresholdText(start)}, ${thresholdText(end)}${last ? ']' : ')'}`;
}

export function decisionColor(index: number, count: number) {
  const percentage = count <= 1 ? 0 : (index / (count - 1)) * 100;
  return `color-mix(in oklab, var(--primary), var(--foreground) ${percentage}%)`;
}
