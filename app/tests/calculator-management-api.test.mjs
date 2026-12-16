import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError } from 'axios';
import { apiClient } from '@/api/api-client.ts';
import * as api from '@/api/calculator-management.api.ts';
import * as schema from '@/schemas/calculator-management.schema.ts';
import { getCalculatorApiError } from '@/lib/calculator-api-error.ts';
export const c = '342bc219-009c-4be8-899a-a3c4d4a03fc3',
  v = 'cb8230fd-5ee5-4efa-ad0e-96a0d005aa4c',
  m = 'e68dccef-1e5b-40bb-bf33-74f479d7a95c';
const assessmentSummary = { totalSubmitted: 0, totalWithFeedback: 0 };
const audit = {
  createdAt: '2026-12-08T12:00:00.000Z',
  updatedAt: '2026-12-08T12:00:00.000Z',
  createdBy: c,
  updatedBy: c,
};
const version = {
  id: v,
  calculatorId: c,
  version: 1,
  status: 'DRAFT',
  ...audit,
};
const calculator = {
  id: c,
  name: 'Synthetic calculator',
  versions: [version],
  publicModelVersionId: null,
  publication: null,
  ...audit,
};
const questionnaire = {
  ...version,
  questions: [],
  decisionOptions: [],
  modelVersions: [],
};
const model = {
  id: m,
  calculatorVersionId: v,
  version: 1,
  status: 'DRAFT',
  source: 'MANUAL',
  parentModelId: null,
  trainingRunId: null,
  questionRules: [],
  decisionRules: [],
  ...audit,
};
const page = (items) => ({
  items,
  total: items.length,
  counts: { all: items.length, published: 0, unpublished: items.length },
  page: 1,
  pageSize: 10,
  totalPages: items.length ? 1 : 0,
});
const vp = `/calculators/${c}/versions/${v}`,
  mp = `${vp}/models/${m}`;
const original = apiClient.defaults.adapter;
afterEach(() => {
  apiClient.defaults.adapter = original;
});
for (const [name, method, url, invoke, data, body] of [
  [
    'list',
    'get',
    '/calculators',
    (t) => api.getManagedCalculators(t),
    page([calculator]),
  ],
  [
    'create',
    'post',
    '/calculators',
    (t) => api.createCalculator(t, { name: ' Trimmed ' }),
    calculator,
    { name: 'Trimmed' },
  ],
  [
    'detail',
    'get',
    `/calculators/${c}`,
    (t) => api.getCalculator(t, c),
    { ...calculator, versions: [version], assessmentSummary },
  ],
  [
    'rename',
    'patch',
    `/calculators/${c}`,
    (t) => api.renameCalculator(t, c, { name: 'Renamed' }),
    calculator,
    { name: 'Renamed' },
  ],
  [
    'create questionnaire',
    'post',
    `/calculators/${c}/versions`,
    (t) => api.createQuestionnaire(t, c),
    questionnaire,
    {},
  ],
  [
    'questionnaire',
    'get',
    vp,
    (t) => api.getQuestionnaire(t, c, v),
    { ...questionnaire, assessmentSummary },
  ],
  [
    'save questionnaire',
    'put',
    `${vp}/questionnaire`,
    (t) =>
      api.saveQuestionnaire(t, c, v, { questions: [], decisionOptions: [] }),
    questionnaire,
    { questions: [], decisionOptions: [] },
  ],
  [
    'confirm questionnaire',
    'post',
    `${vp}/confirm`,
    (t) => api.confirmQuestionnaire(t, c, v),
    questionnaire,
    {},
  ],
  [
    'create model',
    'post',
    `${vp}/models`,
    (t) => api.createModel(t, c, v, { sourceModelVersionId: m }),
    model,
    { sourceModelVersionId: m },
  ],
  ['model', 'get', mp, (t) => api.getModel(t, c, v, m), { ...model, assessmentSummary }],
  [
    'save model',
    'put',
    `${mp}/scoring`,
    (t) =>
      api.saveModelScoring(t, c, v, m, {
        questionRules: [],
        decisionRules: [],
      }),
    model,
    { questionRules: [], decisionRules: [] },
  ],
  [
    'confirm model',
    'post',
    `${mp}/confirm`,
    (t) => api.confirmModel(t, c, v, m),
    model,
    {},
  ],
  [
    'publish',
    'put',
    `/calculators/${c}/publication`,
    (t) => api.setCalculatorPublication(t, c, { modelVersionId: m }),
    calculator,
    { modelVersionId: m },
  ],
  [
    'unpublish',
    'put',
    `/calculators/${c}/publication`,
    (t) => api.setCalculatorPublication(t, c, { modelVersionId: null }),
    calculator,
    { modelVersionId: null },
  ],
])
  test(`management API ${name}: endpoint, token, body and response`, async () => {
    apiClient.defaults.adapter = async (config) => {
      assert.equal(config.method, method);
      assert.equal(config.url, url);
      assert.equal(config.headers.get('Authorization'), 'Bearer synthetic');
      if (body) assert.deepEqual(JSON.parse(config.data), body);
      return { config, data, status: 200, statusText: '', headers: {} };
    };
    assert.deepEqual(await invoke('synthetic'), data);
  });
test('pagination sends explicit defaults and requested pages with cancellation', async () => {
  const controller = new AbortController();
  let count = 0;
  apiClient.defaults.adapter = async (config) => {
    assert.deepEqual(
      config.params,
      count++
        ? {
            page: 2,
            pageSize: 20,
            publication: 'published',
            sortBy: 'updatedAt',
            sortOrder: 'desc',
            search: 'stroke',
          }
        : {
            page: 1,
            pageSize: 10,
            publication: 'all',
            sortBy: 'name',
            sortOrder: 'asc',
          },
    );
    assert.equal(config.signal, controller.signal);
    return { config, data: page([]), status: 200, statusText: '', headers: {} };
  };
  await api.getManagedCalculators('token', {}, controller.signal);
  await api.getManagedCalculators(
    'token',
    {
      page: 2,
      pageSize: 20,
      publication: 'published',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      search: '  stroke  ',
    },
    controller.signal,
  );
});
test('invalid UUIDs, token, payload and pagination fail before transport', async () => {
  let requests = 0;
  apiClient.defaults.adapter = async () => {
    requests++;
    throw Error('Unexpected request');
  };
  for (const promise of [
    api.getCalculator('token', 'bad'),
    api.createCalculator('token', { name: '  ' }),
    api.getManagedCalculators('token', { page: 0 }),
    api.getManagedCalculators('token', { pageSize: 101 }),
    api.getManagedCalculators(''),
    api.setCalculatorPublication('token', c, {}),
  ])
    await assert.rejects(promise);
  assert.equal(requests, 0);
});
test('response schemas reject old list arrays and malformed metadata/decimals', () => {
  assert.equal(
    schema.managedCalculatorsPageSchema.safeParse([calculator]).success,
    false,
  );
  assert.equal(
    schema.managedCalculatorsPageSchema.safeParse({
      ...page([version]),
      pageSize: 101,
    }).success,
    false,
  );
  assert.equal(
    schema.modelSchema.safeParse({
      ...model,
      questionRules: [
        {
          questionId: c,
          weight: 100,
          scoringMethod: 'YES_NO',
          optionRules: [],
        },
      ],
    }).success,
    false,
  );
});
test('draft schemas keep decimal strings and enforce column scale without forcing complete rules', () => {
  assert.ok(
    schema.scoringRequestSchema.safeParse({
      questionRules: [],
      decisionRules: [],
    }).success,
  );
  for (const value of ['100.001', '101', 'NaN', '-1', 100])
    assert.equal(schema.questionWeightSchema.safeParse(value).success, false);
  for (const value of ['0.001', '101', '1.0000001', '1000000000000', 'Infinity'])
    assert.equal(schema.optionWeightSchema.safeParse(value).success, false);
  assert.equal(schema.questionWeightSchema.parse('33.30'), '33.30');
  assert.equal(schema.optionWeightSchema.parse('25.50'), '25.50');
  assert.equal(schema.relativeWeightSchema.parse('0.000001'), '0.000001');
  assert.equal(schema.minScoreSchema.safeParse('0.00001').success, false);
});
test('Axios errors retain status and nested field for future UI forms', async () => {
  const response = {
    status: 400,
    data: {
      field: 'questions[0].options[1].label',
      message: ['Fix this option'],
    },
  };
  const error = new AxiosError(
    'failure',
    undefined,
    undefined,
    undefined,
    response,
  );
  assert.deepEqual(getCalculatorApiError(error), {
    status: 400,
    field: response.data.field,
    messages: ['Fix this option'],
  });
  apiClient.defaults.adapter = async () => {
    throw error;
  };
  await assert.rejects(api.getCalculator('token', c), (e) => e === error);
});
test('aborted reads do not reach transport', async () => {
  apiClient.defaults.adapter = async () => {
    throw Error('Unexpected transport');
  };
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    api.getManagedCalculators('token', {}, controller.signal),
    (e) => e.code === 'ERR_CANCELED',
  );
});

test('updated list and detail contracts require counts and full versions', () => {
  const missing = page([calculator]);
  delete missing.counts;
  assert.equal(
    schema.managedCalculatorsPageSchema.safeParse(missing).success,
    false,
  );
  const detail = { ...calculator };
  delete detail.versions;
  assert.equal(schema.calculatorDetailSchema.safeParse(detail).success, false);
  for (const query of [
    { publication: 'bad' },
    { sortBy: 'bad' },
    { sortOrder: 'bad' },
    { search: 'a'.repeat(201) },
  ])
    assert.equal(
      schema.calculatorListQuerySchema.safeParse(query).success,
      false,
    );
  assert.equal(typeof api.getQuestionnaireVersions, 'undefined');
});


