import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { useAssessmentWorkflow } from '@/stores/assessment-workflow.ts';
import {
  buildAssessmentRequest,
  orderedQuestions,
  isWorkflowPath,
} from '@/lib/assessment-workflow.ts';
const c = '66122e75-2bc8-4377-a782-df7600a11013',
  v = '55ec73ee-fd80-46c0-bb8a-6668cadf73b6',
  m = 'ad665063-3fe5-4227-b883-f7072a6df8d0';
const metadata = {
  subject: 'anonymous',
  calculatorId: c,
  calculatorVersionId: v,
  modelVersionId: m,
  version: 3,
};
const form = {
  calculatorId: c,
  calculatorName: 'Example',
  calculatorVersionId: v,
  modelVersionId: m,
  questions: [
    { id: c, prompt: 'Present?', type: 'YES_NO', position: 10, options: [] },
    {
      id: v,
      prompt: 'Choices?',
      type: 'MULTI_SELECT',
      position: 30,
      options: [
        { id: c, label: 'One', position: 1 },
        { id: m, label: 'Two', position: 2 },
      ],
    },
  ],
};
afterEach(() => useAssessmentWorkflow.getState().clear());
test('new runs clear answers; old responses cannot alter a newer workflow', () => {
  const store = useAssessmentWorkflow.getState();
  const first = store.start(metadata);
  store.answer(first, c, false);
  assert.equal(useAssessmentWorkflow.getState().active.answers[c], false);
  const second = store.start({ ...metadata, modelVersionId: c });
  assert.notEqual(second, first);
  store.answer(first, v, [c]);
  store.clear(first);
  store.setSubmitting(first, true);
  assert.deepEqual(useAssessmentWorkflow.getState().active.answers, {});
  assert.equal(useAssessmentWorkflow.getState().active.submitting, false);
  store.setSubmitting(second, true);
  store.answer(second, c, true);
  assert.deepEqual(useAssessmentWorkflow.getState().active.answers, {});
});
test('payload preserves false and intentional empty multi values; skipped answers stay absent', () => {
  const store = useAssessmentWorkflow.getState();
  const id = store.start(metadata);
  assert.deepEqual(
    buildAssessmentRequest(form, useAssessmentWorkflow.getState().active),
    { modelVersionId: m, answers: [] },
  );
  store.answer(id, c, false);
  store.answer(id, v, []);
  assert.deepEqual(
    buildAssessmentRequest(form, useAssessmentWorkflow.getState().active),
    {
      modelVersionId: m,
      answers: [
        { questionId: c, value: false },
        { questionId: v, value: [] },
      ],
    },
  );
  store.answer(id, c, undefined);
  assert.equal(
    Object.hasOwn(useAssessmentWorkflow.getState().active.answers, c),
    false,
  );
});
test('scope mismatch, wrong question/options and NUMBER fail before any submission', () => {
  const store = useAssessmentWorkflow.getState();
  const id = store.start(metadata);
  assert.throws(() =>
    buildAssessmentRequest(
      { ...form, modelVersionId: c },
      useAssessmentWorkflow.getState().active,
    ),
  );
  store.answer(id, m, true);
  assert.throws(() =>
    buildAssessmentRequest(form, useAssessmentWorkflow.getState().active),
  );
  store.answer(id, m, undefined);
  for (const value of [[c, c], ['not-an-option'], 0, Infinity, '', null]) {
    store.answer(id, v, value);
    assert.throws(() =>
      buildAssessmentRequest(form, useAssessmentWorkflow.getState().active),
    );
  }
  store.answer(id, v, undefined);
  assert.throws(() =>
    buildAssessmentRequest(
      { ...form, questions: [{ ...form.questions[0], type: 'NUMBER' }] },
      useAssessmentWorkflow.getState().active,
    ),
  );
});
test('ordering respects backend positions and only same-workflow step URLs bypass exit confirmation', () => {
  assert.deepEqual(
    orderedQuestions({ ...form, questions: [...form.questions].reverse() }).map(
      (q) => q.position,
    ),
    [10, 30],
  );
  useAssessmentWorkflow.getState().start(metadata);
  const active = useAssessmentWorkflow.getState().active;
  assert.equal(
    isWorkflowPath(`/calculators/${c}/versions/${v}/questions/30`, active),
    true,
  );
  for (const path of [
    '/calculators',
    `/calculators/${c}/versions/${m}/questions/30`,
    `/calculators/${c}/versions/${v}/questions/3/other`,
  ])
    assert.equal(isWorkflowPath(path, active), false);
});
