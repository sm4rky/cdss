import { after, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { AxiosError } from 'axios';
import * as f from './training-fixtures.mjs';
const dom = new JSDOM('<html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
for (const key of [
  'window',
  'document',
  'HTMLElement',
  'Element',
  'Node',
  'getComputedStyle',
  'FormData',
])
  globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(
  dom.window,
);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(
  dom.window,
);
const { createElement: h, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query');
const { AuthContext } = await import('react-oidc-context');
const { createMemoryRouter, RouterProvider } = await import('react-router-dom');
const { TooltipProvider } = await import('@/components/ui/tooltip.tsx');
const { TrainingDetailsPage } =
  await import('@/pages/training-details-page.tsx');
const { apiClient } = await import('@/api/api-client.ts');
const { trainingKeys } = await import('@/hooks/use-training.ts');
const original = apiClient.defaults.adapter;
let root,
  client,
  router,
  container,
  run,
  requests,
  detailFailure,
  baseFailure,
  questionnaireFailure,
  actionFailure,
  release,
  holdAction;
const versionPath = `/calculators/${f.c}/versions/${f.v}`;
const audit = {
  createdAt: f.timestamp,
  updatedAt: f.timestamp,
  createdBy: f.c,
  updatedBy: f.c,
};
const questionnaire = {
  id: f.v,
  calculatorId: f.c,
  version: 1,
  status: 'READY',
  ...audit,
  questions: f.result.proposedFormula.questionRules.map((q, i) => ({
    id: q.questionId,
    position: i + 1,
    prompt: `Question ${i + 1}`,
    type: q.optionRules.length ? 'SINGLE_SELECT' : 'YES_NO',
    options: q.optionRules.map((o, j) => ({
      id: o.questionOptionId,
      label: `Option ${j + 1}`,
      position: j + 1,
    })),
  })),
  decisionOptions: f.result.report.confusionMatrixAxes.order.map((id, i) => ({
    id,
    label: `Decision ${i + 1}`,
    position: i + 1,
  })),
  modelVersions: [],
};
const base = {
  ...f.accepted,
  id: f.m,
  version: 1,
  status: 'READY',
  source: 'MANUAL',
  trainingRunId: null,
};
const reply = (config, data) => ({ config, data, status: 200, headers: {} });
function fail(config, status = 409) {
  throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
    status,
    data: { message: 'This action is no longer available' },
  });
}
async function wait(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  assert.ok(check(), document.body.textContent);
}
async function click(label, scope = document) {
  const node = [...scope.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === label,
  );
  assert.ok(node, `Missing ${label}`);
  await act(async () => node.click());
}
async function mount(value = f.detail, options = {}) {
  run = structuredClone(value);
  requests = [];
  detailFailure = options.status;
  questionnaireFailure = options.questionnaireFailure ?? false;
  baseFailure = options.baseFailure ?? false;
  actionFailure = false;
  holdAction = false;
  release = null;
  apiClient.defaults.adapter = async (config) => {
    requests.push(config);
    if (config.url === '/auth/me')
      return reply(config, { id: f.c, name: 'Clinician', role: 'CLINICIAN' });
    if (config.url === `/training-runs/${f.id}`) {
      if (detailFailure) fail(config, detailFailure);
      return reply(config, run);
    }
    if (config.url === versionPath) {
      if (questionnaireFailure) fail(config, 500);
      return reply(config, {
        ...questionnaire,
        assessmentSummary: { totalSubmitted: 18, totalWithFeedback: 18 },
      });
    }
    if (config.url === `${versionPath}/models/${f.m}`) {
      if (baseFailure) fail(config, 500);
      return reply(config, {
        ...base,
        assessmentSummary: { totalSubmitted: 18, totalWithFeedback: 18 },
      });
    }
    if (config.method === 'post') {
      if (holdAction)
        await new Promise((resolve) => {
          release = resolve;
        });
      if (actionFailure) fail(config);
      if (config.url.endsWith('/cancel')) return reply(config, run);
      if (config.url.endsWith('/accept')) {
        run.resultModel = {
          id: f.accepted.id,
          calculatorVersionId: f.v,
          version: 2,
          status: 'DRAFT',
        };
        return reply(config, f.accepted);
      }
    }
    throw new Error(`Unexpected ${config.url}`);
  };
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  router = createMemoryRouter(
    [
      { path: '/training/:id', element: h(TrainingDetailsPage) },
      {
        path: '/calculators-management/:c/versions/:v/models/:m',
        element: h('h1', null, 'Existing model details'),
      },
    ],
    { initialEntries: [options.path ?? `/training/${f.id}`] },
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      h(
        AuthContext.Provider,
        {
          value: {
            isLoading: false,
            isAuthenticated: true,
            user: { access_token: 'token', profile: { sub: 'alice' } },
          },
        },
        h(
          QueryClientProvider,
          { client },
          h(TooltipProvider, null, h(RouterProvider, { router })),
        ),
      ),
    ),
  );
  await wait(
    () =>
      container.querySelector('h1') &&
      !container.querySelector('[aria-label="Loading training run"]'),
  );
}
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  client?.clear();
  router?.dispose();
  container?.remove();
  apiClient.defaults.adapter = original;
});
after(() => dom.window.close());
test('direct navigation has exactly Overview/Report tabs and resolves real questionnaire/base data', async () => {
  await mount();
  await wait(
    () => !container.querySelector('[aria-label="Loading decision names"]'),
  );
  assert.equal(container.querySelector('h1').textContent, 'Example');
  assert.match(container.textContent, /Run: 9f391a78/);
  assert.match(container.textContent, /Questionnaire v1/);
  assert.deepEqual(
    [...container.querySelectorAll('[role=tab]')].map((n) => n.textContent),
    ['Overview', 'Report'],
  );
  await click('Report');
  await wait(() => container.textContent.includes('Model evaluation'));
  const text = container.textContent;
  assert.ok(
    text.indexOf('Formula comparison') < text.indexOf('Model evaluation'),
  );
  assert.match(text, /Question 1/);
  assert.doesNotMatch(
    text,
    /Optimization|SLSQP|Fit loss|Base range|Candidate range/,
  );
  assert.equal(container.querySelectorAll('svg.recharts-surface').length, 0);
  assert.equal(
    container.querySelector(
      '[aria-label="Evaluation dataset"] [role=tab][aria-selected=true]',
    ).textContent,
    'Testing',
  );
  assert.equal(requests.filter((r) => r.url === versionPath).length, 1);
  assert.equal(
    requests.filter((r) => r.url === `${versionPath}/models/${f.m}`).length,
    1,
  );
});
for (const status of ['QUEUED', 'RUNNING', 'FAILED', 'CANCELLED'])
  test(`${status} preserves configuration without fabricated reports`, async () => {
    await mount({
      ...f.detail,
      status,
      report: null,
      proposedFormula: null,
      startedAt: null,
      finishedAt: null,
    });
    assert.match(container.textContent, /Required clinician agreement/);
    assert.equal(container.textContent.includes('Create Model'), false);
    assert.equal(
      container.textContent.includes('Cancel training'),
      ['QUEUED', 'RUNNING'].includes(status),
    );
    await click('Report');
    assert.doesNotMatch(
      container.textContent,
      /Agreement with clinician feedback/,
    );
  });
for (const status of [401, 403, 404, 500])
  test(`HTTP ${status} handles access/missing/read failures consistently`, async () => {
    await mount(f.detail, { status });
    assert.match(
      container.textContent,
      status === 404
        ? /could not be found/
        : status === 500
          ? /could not be loaded/
          : /do not have access/,
    );
    assert.equal(container.textContent.includes('Create Model'), false);
    assert.equal(container.textContent.includes('Try again'), status === 500);
    assert.equal(
      requests.some((r) => r.url.startsWith('/calculators/')),
      false,
    );
  });
test('invalid ID never fetches a training run', async () => {
  await mount(f.detail, { path: '/training/invalid' });
  assert.match(container.textContent, /Training not found/);
  assert.equal(
    requests.some((r) => r.url.startsWith('/training-runs')),
    false,
  );
});
test('auxiliary questionnaire errors keep historical configuration visible and retry restores real labels', async () => {
  await mount(f.detail, { questionnaireFailure: true });
  await wait(() => container.textContent.includes('Retry questionnaire'));
  assert.match(container.textContent, /Required clinician agreement/);
  assert.doesNotMatch(container.textContent, /Decision 1/);
  questionnaireFailure = false;
  await click('Retry questionnaire');
  await wait(
    () => !container.querySelector('[aria-label="Loading decision names"]'),
  );
});
test('original model errors offer a comparison retry without substituting the editable result model', async () => {
  await mount(f.detail, { baseFailure: true });
  await click('Report');
  await wait(() => container.textContent.includes('Retry comparison'));
  baseFailure = false;
  await click('Retry comparison');
  await wait(() => container.textContent.includes('Formula comparison'));
  assert.equal(
    requests.some((r) => r.url.endsWith(`/models/${f.accepted.id}`)),
    false,
  );
});
test('training result confusion matrix follows dataset selection and uses primary blue', async () => {
  const value = structuredClone(f.detail),
    size = questionnaire.decisionOptions.length;
  for (const [split, total] of [
    ['TRAIN', 4],
    ['VALIDATION', 2],
    ['TEST', 1],
  ]) {
    const matrix = Array.from({ length: size }, () => Array(size).fill(0));
    matrix[0][0] = total;
    value.report.sampleCounts[split] = {
      total,
      byDecision: Object.fromEntries(
        questionnaire.decisionOptions.map((d, i) => [
          d.id,
          i === 0 ? total : 0,
        ]),
      ),
    };
    value.report.baseline[split] = {
      accuracy: 1,
      meanAbsoluteOrdinalError: 0,
      confusionMatrix: matrix,
    };
    value.report.selected[split] = structuredClone(
      value.report.baseline[split],
    );
  }
  await mount(value);
  await click('Report');
  await wait(() => container.querySelector('[role=cell]'));
  assert.doesNotMatch(container.textContent, /decisions matched/);
  const evaluation = container.querySelector('[aria-label="Training result"]');
  assert.ok(evaluation);
  assert.doesNotMatch(evaluation.textContent, /Rows: clinician feedback/);
  assert.equal(
    container
      .querySelector('[aria-label="Evaluation dataset"]')
      .getAttribute('data-variant'),
    'line',
  );
  assert.ok(
    evaluation.querySelector('[aria-label="Training result confusion matrix"]'),
  );
  assert.equal(evaluation.querySelectorAll('[role=cell]').length, size * size);
  assert.equal(evaluation.querySelectorAll('svg.recharts-surface').length, 0);
  assert.doesNotMatch(
    evaluation.textContent,
    /Base model|Clinical Decision Support System/,
  );
  assert.match(evaluation.innerHTML, /var\(--primary\)/);
  await click('Validation');
  assert.equal(container.querySelector('[role=cell]').textContent, '2');
  await click('Training');
  assert.equal(container.querySelector('[role=cell]').textContent, '4');
  assert.doesNotMatch(
    container.textContent,
    /does not cover every decision category/,
  );
});
test('zero agreement remains a real result while empty datasets show unavailable', async () => {
  const value = structuredClone(f.detail),
    size = questionnaire.decisionOptions.length;
  const matrix = Array.from({ length: size }, () => Array(size).fill(0));
  matrix[0][1] = 2;
  value.report.sampleCounts.TEST = {
    total: 2,
    byDecision: { [questionnaire.decisionOptions[0].id]: 2 },
  };
  value.report.baseline.TEST = {
    accuracy: 0,
    meanAbsoluteOrdinalError: 1,
    confusionMatrix: matrix,
  };
  value.report.selected.TEST = structuredClone(value.report.baseline.TEST);
  value.report.sampleCounts.VALIDATION = { total: 0, byDecision: {} };
  await mount(value);
  await click('Report');
  await wait(() => container.querySelector('[role=cell]'));
  assert.doesNotMatch(container.textContent, /decisions matched/);
  assert.equal((container.textContent.match(/0%/g) ?? []).length >= 1, true);
  await click('Validation');
  assert.match(container.textContent, /No assessments in this dataset/);
  assert.doesNotMatch(container.textContent, /0 of 0 decisions matched/);
  assert.match(container.textContent, /Unavailable/);
});
test('baseline retention and missing report are not presented as improvements', async () => {
  const value = structuredClone(f.detail);
  value.report.selection = 'BASELINE_RETAINED';
  await mount(value);
  assert.doesNotMatch(
    container.textContent,
    /No improvement found|Alternative formula selected/,
  );
  assert.match(container.textContent, /Run details/);
  assert.doesNotMatch(
    container.textContent,
    /Training information|has no assessments labeled/,
  );
  run = { ...run, report: null, proposedFormula: null };
  await act(async () =>
    client.setQueryData(trainingKeys.detail('alice', f.id), run),
  );
  await click('Report');
  await wait(() =>
    container.textContent.includes('evaluation report is unavailable'),
  );
  assert.match(
    container.textContent,
    /original training formula is unavailable/,
  );
});
test('status updates preserve tabs and do not refetch immutable inputs', async () => {
  await mount({
    ...f.detail,
    status: 'RUNNING',
    report: null,
    proposedFormula: null,
  });
  await wait(
    () => !container.querySelector('[aria-label="Loading decision names"]'),
  );
  await click('Report');
  await act(async () =>
    client.setQueryData(trainingKeys.detail('alice', f.id), f.detail),
  );
  await wait(() => container.textContent.includes('Model evaluation'));
  assert.equal(
    container.querySelector('[role=tab][data-active]').textContent,
    'Report',
  );
  assert.equal(requests.filter((r) => r.url === versionPath).length, 1);
  assert.equal(
    requests.filter((r) => r.url === `${versionPath}/models/${f.m}`).length,
    1,
  );
});
test('cancel completion race uses actual backend state without optimistic cancellation', async () => {
  await mount({
    ...f.detail,
    status: 'RUNNING',
    report: null,
    proposedFormula: null,
  });
  await click('Cancel training');
  run = structuredClone(f.detail);
  await click('Cancel training', document.querySelector('[role=dialog]'));
  await wait(
    () =>
      !document.querySelector('[role=dialog]') &&
      container.textContent.includes('Succeeded'),
  );
  assert.doesNotMatch(container.textContent, /Training was cancelled/);
  assert.equal(requests.filter((r) => r.url.endsWith('/cancel')).length, 1);
});
test('accept keeps errors, guards duplicate submit and returns the saved model without publishing', async () => {
  await mount();
  await click('Create Model');
  actionFailure = true;
  await click('Create Model', document.querySelector('[role=dialog]'));
  await wait(() => document.querySelector('[role=dialog] [role=alert]'));
  assert.match(
    document.querySelector('[role=dialog] [role=alert]').textContent,
    /no longer available/,
  );
  actionFailure = false;
  holdAction = true;
  await click('Create Model', document.querySelector('[role=dialog]'));
  await wait(() => release);
  await act(async () =>
    document
      .querySelector('[role=dialog] form')
      .dispatchEvent(
        new dom.window.Event('submit', { bubbles: true, cancelable: true }),
      ),
  );
  assert.equal(requests.filter((r) => r.url.endsWith('/accept')).length, 2);
  await act(async () => release());
  await wait(
    () =>
      !document.querySelector('[role=dialog]') &&
      container.textContent.includes('Existing model details'),
  );
  assert.deepEqual(run.report, f.detail.report);
  assert.equal(
    requests.some(
      (r) => r.url.endsWith('/confirm') || r.url.includes('publication'),
    ),
    false,
  );
});
test('Create Model creates one draft and navigates to model details', async () => {
  await mount();
  assert.equal(
    [...container.querySelectorAll('header button')].filter(
      (button) => button.textContent.trim() === 'Create Model',
    ).length,
    1,
  );
  assert.doesNotMatch(container.textContent, /Edit training result/);
  await click('Create Model');
  await click('Create Model', document.querySelector('[role=dialog]'));
  await wait(() => container.textContent.includes('Existing model details'));
  assert.equal(
    router.state.location.pathname,
    `/calculators-management/${f.c}/versions/${f.v}/models/${f.accepted.id}`,
  );
  assert.equal(requests.filter((r) => r.url.endsWith('/accept')).length, 1);
});
for (const status of ['DRAFT', 'READY'])
  test(`already linked ${status} model respects lifecycle and never fetches its edited rules`, async () => {
    await mount({
      ...f.detail,
      resultModel: {
        id: f.accepted.id,
        calculatorVersionId: f.v,
        version: 2,
        status,
      },
    });
    assert.equal(container.textContent.includes('Edit model draft'), false);
    assert.equal(container.textContent.includes('Create Model'), false);
    await click('Report');
    await wait(() => container.textContent.includes('Formula comparison'));
    assert.equal(
      requests.some((r) => r.url.endsWith(`/models/${f.accepted.id}`)),
      false,
    );
  });
