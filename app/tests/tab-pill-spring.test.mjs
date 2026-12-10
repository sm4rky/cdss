import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTabEdge, targetTabEdges, stepTabEdge } from '@/lib/tab-pill-spring.ts';

function advance(start, end, seconds) {
  for (let i = 0; i < seconds * 240; i++) {
    stepTabEdge(start, 1 / 240);
    stepTabEdge(end, 1 / 240);
    assert.ok(Number.isFinite(start.x) && Number.isFinite(end.x));
  }
}

test('tab underline stretches toward travel and settles at a different tab width', () => {
  const start = createTabEdge(0), end = createTabEdge(80);
  targetTabEdges(start, end, 100, 130);
  advance(start, end, 0.1);
  assert.ok((end.x - 80) / 150 > start.x / 100, 'leading edge moves first');
  assert.ok(end.x - start.x > 130, 'underline stretches before settling');
  advance(start, end, 2);
  assert.ok(Math.abs(start.x - 100) < 0.01);
  assert.ok(Math.abs(end.x - 230) < 0.01);
});

test('rapid reversal keeps both edges continuous and swaps the leading edge', () => {
  const start = createTabEdge(0), end = createTabEdge(80);
  targetTabEdges(start, end, 240, 120);
  advance(start, end, 0.1);
  const previous = [start.x, start.velocity, end.x, end.velocity];
  targetTabEdges(start, end, 0, 80);
  assert.deepEqual([start.x, start.velocity, end.x, end.velocity], previous);
  assert.equal(start.stiffness, 620);
  assert.equal(start.damping, 40);
  assert.equal(end.stiffness, 170);
  assert.equal(end.damping, 19);
  advance(start, end, 2);
  assert.ok(Math.abs(start.x) < 0.01);
  assert.ok(Math.abs(end.x - 80) < 0.01);
});
