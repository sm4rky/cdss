import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statsSchema } from '@/schemas/assessment.schema.ts';
import { mondayOfWeek, shiftDate, weekLabel, relativeWeekLabel, statisticsWeek, feedbackCoverage } from '@/lib/assessment-statistics.ts';

test('UTC Monday weeks cross DST, leap days, months and years without local conversion', () => {
  for (const timezone of ['UTC', 'America/New_York', 'Asia/Ho_Chi_Minh']) {
    const previous = process.env.TZ;
    process.env.TZ = timezone;
    try {
      assert.equal(mondayOfWeek(new Date('2026-03-08T23:30:00Z')), '2026-03-02');
      assert.equal(mondayOfWeek(new Date('2026-11-01T23:30:00Z')), '2026-10-26');
      assert.equal(mondayOfWeek(new Date('2026-12-14T00:30:00Z')), '2026-12-14');
      assert.equal(mondayOfWeek(new Date('2027-01-01T12:00:00Z')), '2026-12-28');
      assert.equal(shiftDate('2024-02-26', 6), '2024-03-03');
      assert.equal(shiftDate('2026-03-02', 7), '2026-03-09');
      assert.equal(shiftDate('2026-11-02', -7), '2026-10-26');
    } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
  }
  assert.equal(weekLabel('2026-12-28'), 'Dec 28, 2026 – Jan 3, 2027');
  assert.equal(relativeWeekLabel('2026-12-07','2026-12-07'),'This week');
  assert.equal(relativeWeekLabel('2026-11-30','2026-12-07'),'Last week');
  assert.equal(relativeWeekLabel('2026-11-23','2026-12-07'),'2 weeks ago');
});
test('seven days fill missing entries and stack feedback once, with safe zero coverage', () => {
  const stats = statsSchema.parse({totalSubmitted:13,totalWithFeedback:5,days:[{date:'2026-12-08',submitted:13,withFeedback:5}]});
  const days = statisticsWeek(stats,'2026-12-07','2026-12-10');
  assert.equal(days.length,7);
  assert.deepEqual(days[1],{date:'2026-12-08',total:13,withFeedback:5,withoutFeedback:8});
  assert.ok(days.every(day=>day.total===day.withFeedback+day.withoutFeedback));
  assert.deepEqual(days[6],{date:'2026-12-13',total:0,withFeedback:0,withoutFeedback:0});
  assert.equal(feedbackCoverage(13,5),'38.5%');
  assert.equal(feedbackCoverage(0,0),'—');
  assert.equal(feedbackCoverage(1000,1000),'100%');
});
test('invalid counts, dates, duplicates, totals, intervals and future counts are rejected', () => {
  const valid = {totalSubmitted:3,totalWithFeedback:2,days:[{date:'2026-12-08',submitted:3,withFeedback:2}]};
  for (const invalid of [
    {...valid,totalWithFeedback:4}, {...valid,totalSubmitted:4},
    {...valid,days:[{...valid.days[0],withFeedback:4}]},
    {...valid,days:[{...valid.days[0],submitted:-1}]},
    {...valid,days:[{...valid.days[0],submitted:1.5}]},
    {...valid,days:[{...valid.days[0],date:'2026-02-30'}]},
    {totalSubmitted:6,totalWithFeedback:4,days:[...valid.days,...valid.days]},
  ]) assert.equal(statsSchema.safeParse(invalid).success,false);
  assert.throws(()=>statisticsWeek(valid,'2026-11-30','2026-12-10'));
  assert.throws(()=>statisticsWeek(valid,'2026-12-07','2026-12-07'));
});
