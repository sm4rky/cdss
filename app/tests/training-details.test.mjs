import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import * as f from './training-fixtures.mjs';
import { TrainingRunOverview } from '@/components/training/training-run-overview.tsx';
import { TrainingFormulaComparison } from '@/components/training/training-formula-comparison.tsx';
import { TooltipProvider } from '@/components/ui/tooltip.tsx';
import {
  decimalChange,
  decimalTotal,
  matrixSummary,
  trainingDuration,
} from '@/components/training/training-details-data.ts';
const render = (component) =>
  renderToStaticMarkup(
    h(MemoryRouter, null, h(TooltipProvider, null, component)),
  );
test('historical duration excludes queue wait and handles missing, reversed and sub-second times', () => {
  assert.equal(
    trainingDuration({ ...f.detail, finishedAt: '2026-12-14T12:01:05.000Z' }),
    '1m 5s',
  );
  assert.equal(
    trainingDuration({ ...f.detail, finishedAt: '2026-12-14T12:00:00.100Z' }),
    '<1s',
  );
  assert.equal(trainingDuration({ ...f.detail, startedAt: null }), null);
  assert.equal(
    trainingDuration({ ...f.detail, finishedAt: '2026-12-13T12:00:00.000Z' }),
    null,
  );
});
test('decimal comparisons preserve meaningful four and six place changes and do not classify increases as benefits', () => {
  assert.deepEqual(decimalChange('0.123456', '0.123457'), {
    text: '+0.000001',
    direction: 'increase',
  });
  assert.deepEqual(decimalChange('0.1001', '0.1'), {
    text: '−0.0001',
    direction: 'decrease',
  });
  assert.equal(decimalChange('1.00', '1').text, 'Unchanged');
  assert.equal(decimalChange(undefined, '0').text, 'Unavailable');
  assert.equal(decimalTotal(['33.33', '33.33', '33.34']), '100');
  assert.equal(decimalTotal(['50', undefined]), null);
});
test('matrix validation rejects dimension/count mismatches instead of fabricating values', () => {
  assert.deepEqual(
    matrixSummary(
      [
        [0, 1],
        [2, 3],
      ],
      2,
      6,
    ),
    { max: 3 },
  );
  assert.equal(matrixSummary([[1]], 2, 1), null);
  assert.equal(
    matrixSummary(
      [
        [1, -1],
        [0, 1],
      ],
      2,
      1,
    ),
    null,
  );
  assert.equal(matrixSummary([[1]], 1, 2), null);
});
test('overview shows real configured and actual split counts with dynamically resolved decision names', () => {
  const questionnaire = {
    decisionOptions: f.detail.config.ordinal.decisionOptionIds.map((id, i) => ({
      id,
      label: `Decision ${i + 1}`,
      position: i + 1,
    })),
  };
  const html = render(h(TrainingRunOverview, { run: f.detail, questionnaire }));
  assert.match(html, /Decision distribution/);
  assert.match(html, /Run details/);
  assert.match(html, /grid-cols-1 gap-x-8 gap-y-6 text-sm md:grid-cols-2/);
  assert.doesNotMatch(
    html,
    /Training outcome|No improvement found|has no assessments labeled/,
  );
  assert.doesNotMatch(html, /Confirmed decision order/);
  assert.match(html, /60%/);
  assert.match(html, /Decision 1/);
  assert.doesNotMatch(html, /seed|solver|SLSQP/i);
  for (const status of ['QUEUED', 'RUNNING', 'FAILED', 'CANCELLED']) {
    const content = render(
      h(TrainingRunOverview, {
        run: {
          ...f.detail,
          status,
          report: null,
          startedAt: null,
          finishedAt: null,
        },
        questionnaire,
      }),
    );
    assert.doesNotMatch(content, /eligible assessments|Training duration/);
    assert.match(content, /60%/);
    assert.match(content, /Actual assessment counts are available/);
  }
});
test('formula comparison matches parameters by IDs, orders real text and keeps thresholds compact', () => {
  const questionnaire = {
    questions: [
      { id: 'any', position: 2, prompt: 'Any symptom', options: [] },
      {
        id: 'q',
        position: 1,
        prompt: 'Symptoms',
        options: [
          { id: 'b', position: 2, label: 'Severe' },
          { id: 'a', position: 1, label: 'Mild' },
        ],
      },
    ],
    decisionOptions: [
      { id: 'high', position: 2, label: 'High' },
      { id: 'low', position: 1, label: 'Low' },
    ],
  };
  const base = {
    questionRules: [
      {
        questionId: 'any',
        weight: '40',
        scoringMethod: 'ANY_SELECTED',
        optionRules: [],
      },
      {
        questionId: 'q',
        weight: '60',
        scoringMethod: 'SINGLE_OPTION',
        optionRules: [
          { questionOptionId: 'a', weight: '1' },
          { questionOptionId: 'b', weight: '3' },
        ],
      },
    ],
    decisionRules: [
      { decisionOptionId: 'high', minScore: '0' },
      { decisionOptionId: 'low', minScore: '0' },
    ],
  };
  const result = structuredClone(base);
  result.questionRules.reverse();
  result.questionRules[0].weight = '65';
  result.decisionRules[0].minScore = '0.0001';
  const html = render(
    h(TrainingFormulaComparison, { questionnaire, base, result }),
  );
  assert.ok(html.indexOf('Symptoms') < html.indexOf('Any symptom'));
  assert.match(html, /\+5 pp/);
  assert.match(html, /\+0.0001/);
  assert.match(html, />25%<\//);
  assert.match(html, />75%<\//);
  assert.match(html, /Unchanged/);
  assert.match(html, />Total</);
  assert.doesNotMatch(html, /Base range|Candidate range|Empty range/);
  assert.equal((html.match(/<details/g) ?? []).length, 1);
});
