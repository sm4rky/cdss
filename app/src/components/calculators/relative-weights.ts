import { optionWeightSchema } from '@/schemas/calculator-management.schema';

// Fractions are JSON-safe so the form can compare dirty state without losing precision.
type Fraction = { numerator: string; denominator: string };
export type WeightEntry = {
  id: string;
  percentage: string;
  relative: string;
  exact: Fraction | null;
};
export type WeightGroup = {
  entries: WeightEntry[];
  relativeMode: boolean;
  percentEdited: boolean;
  referenceId: string | null;
};
const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a);
function fraction(n: bigint, d: bigint): Fraction {
  const divisor = gcd(n, d);
  return { numerator: String(n / divisor), denominator: String(d / divisor) };
}
function parse(value: string): Fraction | null {
  if (!optionWeightSchema.safeParse(value.trim()).success) return null;
  const [whole, decimal = ''] = value.trim().split('.');
  const scale = 10n ** BigInt(decimal.length);
  return fraction(BigInt(whole) * scale + BigInt(decimal || '0'), scale);
}
function add(a: Fraction, b: Fraction) {
  return fraction(
    BigInt(a.numerator) * BigInt(b.denominator) +
      BigInt(b.numerator) * BigInt(a.denominator),
    BigInt(a.denominator) * BigInt(b.denominator),
  );
}
function decimal(value: Fraction, places = 6) {
  const scale = 10n ** BigInt(places);
  const denominator = BigInt(value.denominator);
  const rounded =
    (BigInt(value.numerator) * scale * 2n + denominator) / (2n * denominator);
  const tail = (rounded % scale)
    .toString()
    .padStart(places, '0')
    .replace(/0+$/, '');
  return `${rounded / scale}${tail ? `.${tail}` : ''}`;
}
function basisPoints(value: bigint) {
  const tail = (value % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return `${value / 100n}${tail ? `.${tail}` : ''}`;
}
// Largest remainders preserve exactly 100.00%, including thirds and sixths.
export function normalizedPercentages(entries: WeightEntry[]): string[] {
  const sum = entries.reduce(
    (total, entry) => (entry.exact ? add(total, entry.exact) : total),
    fraction(0n, 1n),
  );
  if (sum.numerator === '0')
    return entries.map((entry) => (entry.exact ? '0' : ''));
  const shares = entries.map((entry, index) => {
    const numerator = entry.exact
      ? BigInt(entry.exact.numerator) * BigInt(sum.denominator) * 10000n
      : 0n;
    const denominator = entry.exact
      ? BigInt(entry.exact.denominator) * BigInt(sum.numerator)
      : 1n;
    return {
      index,
      value: numerator / denominator,
      remainder: numerator % denominator,
      denominator,
    };
  });
  let remaining = 10000n - shares.reduce((sum, share) => sum + share.value, 0n);
  const order = [...shares].sort((a, b) => {
    const difference =
      b.remainder * a.denominator - a.remainder * b.denominator;
    return difference > 0n ? 1 : difference < 0n ? -1 : a.index - b.index;
  });
  for (const share of order) {
    if (remaining <= 0n) break;
    share.value += 1n;
    remaining -= 1n;
  }
  return shares.map((share, index) =>
    entries[index].exact ? basisPoints(share.value) : '',
  );
}
export function createWeightGroup(
  items: { id: string; weight: string }[],
  questionPercentages: boolean,
): WeightGroup {
  const entries = items.map(({ id, weight }) => ({
    id,
    percentage: questionPercentages ? weight : '',
    relative: weight,
    exact: parse(weight),
  }));
  const percentages = questionPercentages
    ? entries.map((entry) => entry.percentage)
    : normalizedPercentages(entries);
  return {
    relativeMode: false,
    percentEdited: false,
    referenceId: null,
    entries: entries.map((entry, index) => ({
      ...entry,
      percentage: percentages[index],
    })),
  };
}
export function displayedPercentages(group: WeightGroup) {
  return group.relativeMode
    ? normalizedPercentages(group.entries)
    : group.entries.map((entry) => entry.percentage);
}
export function editPercentage(
  group: WeightGroup,
  id: string,
  value: string,
): WeightGroup {
  return {
    ...group,
    percentEdited: true,
    referenceId: null,
    entries: group.entries.map((entry) =>
      entry.id === id ? { ...entry, percentage: value } : entry,
    ),
  };
}
export function editRelative(
  group: WeightGroup,
  id: string,
  value: string,
): WeightGroup {
  return {
    ...group,
    referenceId: id === group.referenceId ? null : group.referenceId,
    entries: group.entries.map((entry) =>
      entry.id === id
        ? { ...entry, relative: value, exact: parse(value) }
        : entry,
    ),
  };
}
export function toggleRelative(
  group: WeightGroup,
  relativeMode: boolean,
): WeightGroup {
  const percentages = displayedPercentages(group);
  return {
    ...group,
    relativeMode,
    percentEdited: false,
    entries: group.entries.map((entry, index) =>
      relativeMode && group.percentEdited
        ? {
            ...entry,
            relative: entry.percentage,
            exact: parse(entry.percentage),
          }
        : { ...entry, percentage: percentages[index] },
    ),
  };
}
export function canReference(entry: WeightEntry) {
  const value = parse(entry.relative);
  return !!value && BigInt(value.numerator) > 0n;
}
export function referenceWeight(
  group: WeightGroup,
  id: string,
): { group: WeightGroup; error?: string } {
  const source = group.entries.find((entry) => entry.id === id);
  if (!source?.exact || !canReference(source))
    return {
      group,
      error: 'Choose a positive, configured weight as the reference.',
    };
  const entries = group.entries.map((entry) => {
    if (!entry.exact) return entry;
    const exact = fraction(
      BigInt(entry.exact.numerator) * BigInt(source.exact!.denominator),
      BigInt(entry.exact.denominator) * BigInt(source.exact!.numerator),
    );
    return { ...entry, exact, relative: decimal(exact) };
  });
  if (
    entries.some(
      (entry) =>
        entry.exact &&
        (!optionWeightSchema.safeParse(entry.relative).success ||
          (entry.exact.numerator !== '0' &&
            parse(entry.relative)?.numerator === '0')),
    )
  )
    return {
      group,
      error:
        'This reference exceeds the supported weight precision. Choose another reference.',
    };
  return { group: { ...group, entries, referenceId: id } };
}
export function equalWeights(group: WeightGroup): WeightGroup {
  const entries = group.entries.map((entry) => ({
    ...entry,
    relative: '1',
    exact: fraction(1n, 1n),
  }));
  const percentages = normalizedPercentages(entries);
  return {
    ...group,
    percentEdited: false,
    referenceId: null,
    entries: entries.map((entry, index) => ({
      ...entry,
      percentage: percentages[index],
    })),
  };
}
export function relativePayload(group: WeightGroup) {
  return group.entries.map((entry) =>
    group.percentEdited && !group.relativeMode
      ? entry.percentage.trim()
      : entry.relative.trim(),
  );
}
export function percentageTotal(group: WeightGroup) {
  const sum = displayedPercentages(group).reduce((total, value) => {
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(value.trim())) return total;
    const [whole, tail = ''] = value.trim().split('.');
    return total + BigInt(whole) * 100n + BigInt(tail.padEnd(2, '0'));
  }, 0n);
  return basisPoints(sum);
}
