import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canReference, createWeightGroup, displayedPercentages, editPercentage, editRelative, equalWeights, normalizedPercentages, percentageTotal, referenceWeight, relativePayload, toggleRelative } from '@/components/calculators/relative-weights.ts';
import { initialScoringValues, scoringSubmission } from '@/components/calculators/model-scoring-form.ts';

const make = weights => createWeightGroup(weights.map((weight, index) => ({ id: `q${index}`, weight })), true);
test('reference questions rescale to one without changing percentages, including repeated rebasing', () => {
  let group = toggleRelative(make(['25', '20', '15', '40']), true);
  group = referenceWeight(group, 'q1').group;
  assert.deepEqual(group.entries.map(entry => entry.relative), ['1.25', '1', '0.75', '2']);
  assert.deepEqual(displayedPercentages(group), ['25', '20', '15', '40']);
  for (let i = 0; i < 20; i++) group = referenceWeight(group, `q${i % 4}`).group;
  assert.deepEqual(displayedPercentages(group), ['25', '20', '15', '40']);
});
test('fractional rebasing keeps exact proportions despite six-decimal display rounding', () => {
  let group = toggleRelative(make(['1', '3', '96']), true);
  const before = displayedPercentages(group);
  group = referenceWeight(group, 'q1').group;
  assert.equal(group.entries[0].relative, '0.333333');
  assert.deepEqual(displayedPercentages(group), before);
  group = referenceWeight(group, 'q0').group;
  assert.deepEqual(group.entries.map(entry => entry.relative), ['1', '3', '96']);
});
test('zero, missing and invalid weights cannot be references; unsupported scales are rejected', () => {
  const group = toggleRelative(make(['0', '', '2']), true);
  assert.deepEqual(group.entries.map(canReference), [false, false, true]);
  assert.equal(referenceWeight(group, 'q0').group, group);
  assert.ok(referenceWeight(group, 'q1').error);
  const extreme = toggleRelative(make(['0.000001', '999999999999']), true);
  assert.ok(referenceWeight(extreme, 'q0').error);
  assert.ok(referenceWeight(extreme, 'q1').error);
});
test('equal weights allocate exactly 100 percent for thirds and sixths', () => {
  for (const count of [3, 6, 7]) {
    const group = equalWeights(make(Array(count).fill('')));
    assert.equal(percentageTotal(group), '100');
    assert.ok(group.entries.every(entry => entry.relative === '1'));
    assert.equal(percentageTotal(toggleRelative(group, true)), '100');
  }
  assert.deepEqual(displayedPercentages(equalWeights(make(['', '', '']))), ['33.34', '33.33', '33.33']);
});
test('percentage editing and toggling reseed relative weights without stale ratios', () => {
  let group = make(['60', '40']);
  group = editPercentage(group, 'q0', '75');
  group = editPercentage(group, 'q1', '25');
  group = toggleRelative(group, true);
  assert.deepEqual(group.entries.map(entry => entry.relative), ['75', '25']);
  group = referenceWeight(group, 'q1').group;
  assert.deepEqual(group.entries.map(entry => entry.relative), ['3', '1']);
  group = editRelative(group, 'q0', '1');
  assert.deepEqual(displayedPercentages(group), ['50', '50']);
  group = toggleRelative(group, false);
  assert.deepEqual(displayedPercentages(group), ['50', '50']);
});
test('option percentages are local to the question and API keeps relative values', () => {
  let group = createWeightGroup([{ id: 'a', weight: '1' }, { id: 'b', weight: '3' }], false);
  assert.deepEqual(displayedPercentages(group), ['25', '75']);
  assert.deepEqual(relativePayload(group), ['1', '3']);
  group = toggleRelative(group, true);
  group = referenceWeight(group, 'b').group;
  assert.equal(group.entries[1].relative, '1');
  assert.deepEqual(displayedPercentages(group), ['25', '75']);
  assert.deepEqual(relativePayload(equalWeights(group)), ['1', '1']);
});
const questionnaire = { questions: [
  { id: 'q0', position: 1, type: 'YES_NO', options: [] },
  { id: 'q1', position: 2, type: 'SINGLE_SELECT', options: [{ id: 'a', position: 1 }, { id: 'b', position: 2 }] },
], decisionOptions: [{ id: 'low', position: 1 }, { id: 'high', position: 2 }] };
const model = { questionRules: [
  { questionId: 'q0', weight: '80', scoringMethod: 'YES_NO', optionRules: [] },
  { questionId: 'q1', weight: '20', scoringMethod: 'SINGLE_OPTION', optionRules: [{ questionOptionId: 'a', weight: '1' }, { questionOptionId: 'b', weight: '3' }] },
], decisionRules: [{ decisionOptionId: 'low', minScore: '0' }, { decisionOptionId: 'high', minScore: '50' }] };
test('submission sends question percentages and option ratios, not option percentages', () => {
  const values = initialScoringValues(questionnaire, model);
  values.questions = referenceWeight(toggleRelative(values.questions, true), 'q1').group;
  const result = scoringSubmission(values, questionnaire, true);
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.body.questionRules.map(rule => rule.weight), ['80', '20']);
  assert.deepEqual(result.body.questionRules[1].optionRules.map(rule => rule.weight), ['1', '3']);
  assert.equal(Number(displayedPercentages(values.options.q1)[1]) * 20 / 100, 15);
});
test('submission validates raw percent/relative inputs, totals and unsupported Number scoring', () => {
  const values = initialScoringValues(questionnaire, model);
  values.questions = editPercentage(values.questions, 'q0', '110');
  assert.ok(scoringSubmission(values, questionnaire, false).errors['questions.q0']);
  values.questions = editPercentage(values.questions, 'q0', '70');
  assert.ok(scoringSubmission(values, questionnaire, true).errors.questions);
  values.questions = toggleRelative(values.questions, true);
  values.questions = editRelative(values.questions, 'q0', '-1');
  assert.ok(scoringSubmission(values, questionnaire, false).errors['questions.q0']);
  values.questions = editRelative(values.questions, 'q0', '1.1234567');
  assert.ok(scoringSubmission(values, questionnaire, false).errors['questions.q0']);
  const numeric = { ...questionnaire, questions: [{ ...questionnaire.questions[0], type: 'NUMBER' }, questionnaire.questions[1]] };
  assert.ok(scoringSubmission(initialScoringValues(numeric, model), numeric, true).errors['method.q0']);
});
test('drafts may be incomplete, but option edits cannot be silently dropped without a question weight', () => {
  const values = initialScoringValues(questionnaire, { questionRules: [], decisionRules: [] });
  assert.deepEqual(scoringSubmission(values, questionnaire, false).body, { questionRules: [], decisionRules: [{ decisionOptionId: 'low', minScore: '0' }] });
  values.options.q1 = equalWeights(values.options.q1);
  assert.ok(scoringSubmission(values, questionnaire, false).errors['questions.q1']);
});
test('relative mode rejects zero denominators and option percent mode checks its local total', () => {
  const values = initialScoringValues(questionnaire, model);
  values.questions = toggleRelative(make(['0', '0']), true);
  assert.ok(scoringSubmission(values, questionnaire, true).errors.questions);
  values.questions = initialScoringValues(questionnaire, model).questions;
  values.options.q1 = editPercentage(values.options.q1, 'a', '20');
  assert.ok(scoringSubmission(values, questionnaire, true).errors['options.q1']);
  values.options.q1 = editPercentage(values.options.q1, 'b', '80');
  assert.deepEqual(scoringSubmission(values, questionnaire, true).errors, {});
  assert.deepEqual(scoringSubmission(values, questionnaire, true).body.questionRules[1].optionRules.map(rule => rule.weight), ['20', '80']);
});
