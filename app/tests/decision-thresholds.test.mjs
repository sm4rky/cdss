import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thresholdUnits, thresholdText, thresholdErrors, thresholdGroups, thresholdDirection, scoreRange } from '@/components/calculators/decision-thresholds.ts';
const rows = values => values.map((minScore, index) => ({ id: String(index), minScore }));
const units = values => values.map(thresholdUnits);

test('threshold validation uses exact four-place decimals, accepts ties, and rejects invalid raw inputs', () => {
  assert.equal(thresholdUnits('35.0000'), thresholdUnits('35'));
  assert.equal(thresholdText(thresholdUnits('35.0001')), '35.0001');
  for (const value of ['-1', '110', '1.12345', 'abc', '0.']) assert.equal(thresholdUnits(value), null);
  for (const values of [['0', '35', '35', '35', '35', '100'], ['0', '0', '0', '0'], ['0', '100', '100']]) assert.deepEqual(thresholdErrors(rows(values), true), {});
  for (const values of [['0', '110'], ['0', '-1'], ['0', '35.0001', '35'], ['1', '50']]) assert.ok(Object.keys(thresholdErrors(rows(values))).length);
  assert.deepEqual(thresholdErrors(rows(['0', '', ''])), {});
  assert.equal(Object.keys(thresholdErrors(rows(['0', '', '']), true)).length, 2);
});

test('groups expose only movable edges, including all zero and multiple groups at endpoints', () => {
  const scores = units(['0', '0', '35', '35.0000', '35', '35', '100', '100']);
  const groups = thresholdGroups(scores);
  assert.deepEqual(groups.map(g => g.indexes), [[0, 1], [2, 3, 4, 5], [6, 7]]);
  assert.deepEqual(groups.map(g => g.indexes.map(i => thresholdDirection(g.indexes, i, scores))), [[null, 'Drag right'], ['Drag left', null, null, 'Drag right'], ['Drag left', null]]);
  const zeros = units(['0', '0', '0', '0']);
  assert.deepEqual([0, 1, 2, 3].map(i => thresholdDirection([0, 1, 2, 3], i, zeros)), [null, null, null, 'Drag right']);
});

test('ranges are half-open, tied predecessors empty, and the final decision includes 100', () => {
  const scores = units(['0', '35', '35', '35', '35', '100']);
  assert.deepEqual(scores.map((_, i) => scoreRange(scores, i)), ['[0, 35)', 'Empty range', 'Empty range', 'Empty range', '[35, 100)', '[100, 100]']);
  assert.equal(scoreRange(units(['0', '']), 0), 'Not set');
  assert.equal(scoreRange(units(['0', '0']), 1), '[0, 100]');
});
