import { statsSchema } from '@/schemas/assessment.schema';
import type { z } from 'zod';

export type AssessmentStats = z.infer<typeof statsSchema>;
export type AssessmentStatisticsDay = {
  date: string;
  total: number;
  withFeedback: number;
  withoutFeedback: number;
};

// The API groups by UTC day and accepts inclusive YYYY-MM-DD boundaries.
export function utcDate(date: Date) {
  return date.toISOString().slice(0, 10);
}
export function shiftDate(date: string, days: number) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return utcDate(next);
}
export function mondayOfWeek(date = new Date()) {
  return shiftDate(utcDate(date), -((date.getUTCDay() + 6) % 7));
}
const shortMonth = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
});
export const fullStatisticsDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});
export const shortStatisticsDay = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});
export const statisticsNumber = new Intl.NumberFormat('en-US');
const percentage = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
export function feedbackCoverage(total: number, withFeedback: number) {
  return total === 0
    ? '—'
    : `${percentage.format((withFeedback / total) * 100)}%`;
}
export function weekLabel(start: string) {
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${shiftDate(start, 6)}T00:00:00Z`);
  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  return `${shortMonth.format(first)} ${first.getUTCDate()}${sameYear ? '' : `, ${first.getUTCFullYear()}`} – ${shortMonth.format(last)} ${last.getUTCDate()}, ${last.getUTCFullYear()}`;
}
export function relativeWeekLabel(start: string, current: string) {
  // Count calendar weeks, rather than elapsed milliseconds across local DST.
  let weeks = 0;
  for (let cursor = start; cursor < current; cursor = shiftDate(cursor, 7))
    weeks++;
  return weeks === 0
    ? 'This week'
    : weeks === 1
      ? 'Last week'
      : `${statisticsNumber.format(weeks)} weeks ago`;
}
export function statisticsWeek(
  stats: AssessmentStats,
  start: string,
  today = utcDate(new Date()),
): AssessmentStatisticsDay[] {
  const end = shiftDate(start, 6);
  const byDate = new Map(stats.days.map((day) => [day.date, day]));
  if (
    stats.days.some(
      (day) =>
        day.date < start ||
        day.date > end ||
        (day.date > today && day.submitted > 0),
    )
  )
    throw new Error('Invalid statistics interval');
  return Array.from({ length: 7 }, (_, index) => {
    const date = shiftDate(start, index);
    const day = byDate.get(date);
    const total = day?.submitted ?? 0;
    const withFeedback = day?.withFeedback ?? 0;
    return { date, total, withFeedback, withoutFeedback: total - withFeedback };
  });
}
