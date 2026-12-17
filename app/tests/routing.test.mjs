import { after, afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { AxiosError } from 'axios';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://127.0.0.1:5173/',
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
// dnd-kit uses Node's AbortController here; bridge its signals to JSDOM's realm.
// Keep Node globals intact because React Router's Request needs native signals.
const addDOMListener = dom.window.EventTarget.prototype.addEventListener;
dom.window.EventTarget.prototype.addEventListener = function(type, listener, options) {
  if (options?.signal && !(options.signal instanceof dom.window.AbortSignal)) {
    const controller = new dom.window.AbortController();
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    options = { ...options, signal: controller.signal };
  }
  return addDOMListener.call(this, type, listener, options);
};
globalThis.FormData = dom.window.FormData;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let systemDark = false;
const mediaQueries = new Map();
window.matchMedia = (query) => {
  if (!mediaQueries.has(query)) {
    const listeners = new Set();
    mediaQueries.set(query, {
      media: query,
      get matches() { return query.includes('prefers-color-scheme') ? systemDark : window.innerWidth < 768; },
      addEventListener: (_, listener) => listeners.add(listener),
      removeEventListener: (_, listener) => listeners.delete(listener),
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
      notify() { for (const listener of listeners) listener(this); },
    });
  }
  return mediaQueries.get(query);
};
function updateMedia() { for (const media of mediaQueries.values()) media.notify(); }
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
});

const { createElement: h, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, RouterProvider, matchRoutes, useParams } =
  await import('react-router-dom');
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query');
const { AuthContext } = await import('react-oidc-context');
const { ThemeProvider } = await import('next-themes');
const { TooltipProvider } = await import('@/components/ui/tooltip.tsx');
const { Toaster } = await import('@/components/ui/sonner.tsx');
const { toast } = await import('sonner');
const { apiClient } = await import('@/api/api-client.ts');
const { routes } = await import('@/app/routes.tsx');
const { CalculatorQuestionPage } =
  await import('@/pages/calculator-question-page.tsx');
const { useAssessmentWorkflow } = await import('@/stores/assessment-workflow.ts');
const { assessmentKeys } = await import('@/hooks/use-assessments.ts');
const { AssessmentStatistics } = await import('@/components/assessments/assessment-statistics.tsx');
const { mondayOfWeek, shiftDate, weekLabel } = await import('@/lib/assessment-statistics.ts');
function StatisticsFixture() { const { scopeId } = useParams(); return h(AssessmentStatistics, scopeId ? { calculatorId: scopeId } : {}); }
const { getPostLoginDestination } = await import('@/lib/auth-callback.ts');
const { clinicianNavigation, isNavigationItemActive } = await import('@/config/navigation.ts');

const publicRoutes = [
  ['/calculators', 'Clinical Decision Support'],
  ['/calculators/c1/versions/v1/questions/1', 'Questionnaire unavailable'],
  ['/results/a1', 'Result unavailable'],
];
const clinicianRoutes = [
  ['/calculators-management', 'Calculators management'],
  ['/calculators-management/c1', 'Calculator not found'],
  ['/calculators-management/c1/versions/v1', 'Questionnaire not found'],
  ['/calculators-management/c1/versions/v1/edit', 'Questionnaire not found'],
  ['/calculators-management/c1/versions/v1/models/m1', 'Model not found'],
  [
    '/calculators-management/c1/versions/v1/models/m1/edit',
    'Model not found',
  ],
  ['/assessments', 'Assessment history'],
  ['/assessments/a1', 'Assessment not found'],
  ['/training', 'Training runs'],
  ['/training/new', 'Training configuration'],
  ['/training/t1', 'Training not found'],
];

const originalAdapter = apiClient.defaults.adapter;
let auth;
let role;
let requests;
let loginCalls;
let silentCalls;
let router;
let client;
let root;
let container;
let transport;
let publicTransport;
let publicRequests;
let managementRequests;
let managementTransport;
let questionnaireTransport;
let questionnaireRequests;
let resultRequests;
let resultTransport;
let historyRequests;
let trainingRequests;
let historyTransport;
let statsRequests;
let statsTransport;
const calculatorId = '66122e75-2bc8-4377-a782-df7600a11013';
const versionId = '76122e75-2bc8-4377-a782-df7600a11013';
const modelId = '86122e75-2bc8-4377-a782-df7600a11013';
const audit = { createdAt: '2026-12-08T12:00:00Z', updatedAt: '2026-12-08T12:00:00Z', createdBy: calculatorId, updatedBy: calculatorId };
function detailFixture() { return { assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 }, id: calculatorId, name: 'Clinical score', publicModelVersionId: null, publication: null, versions: [], ...audit }; }
function versionFixture() { return { assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 }, id: versionId, calculatorId, version: 1, status: 'READY', ...audit }; }
function modelFixture() {
  return { assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 }, id: modelId, calculatorVersionId: versionId, version: 1, status: 'READY', source: 'MANUAL', parentModelId: null, trainingRunId: null, ...audit,
    questionRules: [
      { questionId: calculatorId, weight: '60.00', scoringMethod: 'YES_NO', optionRules: [] },
      { questionId: modelId, weight: '40.00', scoringMethod: 'SINGLE_OPTION', optionRules: [{ questionOptionId: calculatorId, weight: '100.00' }, { questionOptionId: modelId, weight: '0.00' }] },
    ], decisionRules: [{ decisionOptionId: versionId, minScore: '0.0000' }] };
}

function pageText() {
  return container.querySelector('main h1')?.textContent ?? container.querySelector('main')?.textContent ?? '';
}

function authenticated() {
  return {
    ...auth,
    isAuthenticated: true,
    user: {
      profile: { sub: 'verified-sub', role: 'CLINICIAN' },
      access_token: 'synthetic-token',
      refresh_token: 'synthetic-refresh',
    },
  };
}

function response(config, status, body) {
  const result = { status, data: body, headers: {}, statusText: '', config };
  if (status >= 400)
    throw new AxiosError(
      'API failure',
      AxiosError.ERR_BAD_RESPONSE,
      config,
      undefined,
      result,
    );
  return result;
}

function tree() {
  return h(
    AuthContext.Provider,
    { value: auth },
    h(ThemeProvider, { attribute: 'class', defaultTheme: 'system' },
      h(TooltipProvider, null, h(QueryClientProvider, { client }, h(RouterProvider, { router }), h(Toaster))),
    ),
  );
}

async function mount(path, entries = [path]) {
  client = new QueryClient();
  router = createMemoryRouter([...routes, {path:'/statistics-test/:scopeId?',element:h(StatisticsFixture)}], { initialEntries: entries });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(tree());
  });
}

async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
  assert.ok(
    check(),
    `Unexpected output: ${container.textContent}; location: ${router.state.location.pathname}`,
  );
}

async function navigate(path) {
  await act(async () => {
    await router.navigate(path);
  });
}

beforeEach(() => {
  window.innerWidth = 1024;
  systemDark = false;
  window.localStorage.clear();
  updateMedia();
  requests = [];
  publicRequests = [];
  managementRequests = [];
  questionnaireRequests = [];
  resultRequests = [];
  historyRequests = [];
  trainingRequests = [];
  statsRequests = [];
  statsTransport = async config => response(config,200,{totalSubmitted:0,totalWithFeedback:0,days:[]});
  historyTransport = async config => response(config,200,{items:[],total:0,page:config.params.page,pageSize:config.params.pageSize,totalPages:0});
  resultTransport = async config => response(config,404,{message:'Missing assessment'});
  questionnaireTransport = async config => response(config, 200, {
    calculatorId: config.url.split('/')[2], calculatorName: 'IBCS', calculatorVersionId: 'e26144ba-a1eb-4c91-8096-b2c182bba3cb', modelVersionId: '1cda36d7-1881-4db3-991b-e27cc5570f2a',
    questions: [{ id: '44e368e0-f538-45b7-83ba-b954acc58c44', prompt: 'Synthetic question?', type: 'YES_NO', position: 1, options: [] }],
  });
  managementTransport = async config => config.url !== '/calculators' ? response(config, 200, detailFixture()) : response(config, 200, {
    items: [], total: 0, page: config.params.page, pageSize: config.params.pageSize,
    totalPages: 0, counts: { all: 0, published: 0, unpublished: 0 },
  });
  publicTransport = async (config) => response(config, 200, []);
  loginCalls = 0;
  silentCalls = 0;
  role = 'PUBLIC';
  auth = {
    isLoading: false,
    isAuthenticated: false,
    user: null,
    error: undefined,
    signinRedirect: async () => {
      loginCalls++;
    },
    signinSilent: async () => {
      silentCalls++;
      return null;
    },
  };
  transport = async (config) =>
    response(config, 200, {
      id: 'b47cb33a-d888-4aa0-a34a-f452ef990e48',
      name: 'User',
      role,
    });
  apiClient.defaults.adapter = (config) => {
    if (config.url === '/training-runs') {
      trainingRequests.push(config);
      return response(config, 200, { items: [], total: 0, page: config.params.page, pageSize: config.params.pageSize, totalPages: 0 });
    }
    if (config.url === '/assessments/stats') { statsRequests.push(config);return statsTransport(config); }
    if (config.url === '/assessments') {
      historyRequests.push(config);
      return historyTransport(config);
    }
    if (/^\/assessments\/[0-9a-f-]{36}(\/feedback\/me)?$/.test(config.url)) {
      resultRequests.push(config);
      return resultTransport(config);
    }
    if (config.url.endsWith('/assessment-form') || /\/calculators\/[^/]+\/assessments$/.test(config.url)) {
      questionnaireRequests.push(config);
      return questionnaireTransport(config);
    }
    if (config.url === '/calculators' || config.url.startsWith('/calculators/') && config.url !== '/calculators/public') {
      managementRequests.push(config);
      return managementTransport(config);
    }
    if (config.url === '/calculators/public') {
      publicRequests.push(config);
      return publicTransport(config);
    }
    requests.push(config);
    return transport(config);
  };
});

afterEach(async () => {
  toast.dismiss();
  await act(async () => {
    root?.unmount();
    useAssessmentWorkflow.getState().clear();
    client?.clear();
    router?.dispose();
  });
  container?.remove();
  root = client = router = container = undefined;
  apiClient.defaults.adapter = originalAdapter;
});
after(() => {
  dom.window.close();
});

for (const state of ['anonymous', 'PUBLIC', 'CLINICIAN']) {
  test(`${state} can access all public routes without repeating user lookup`, async () => {
    role = state === 'anonymous' ? 'PUBLIC' : state;
    if (state !== 'anonymous') auth = authenticated();
    await mount('/calculators');
    for (const [path, label] of publicRoutes) {
      await navigate(path);
      await waitFor(() => pageText() === label);
      assert.equal(router.state.location.pathname, path);
    }
    assert.equal(requests.length, state === 'anonymous' ? 0 : 1);
    assert.equal(trainingRequests.length, 0);
    assert.equal(loginCalls, 0);
  });

  test(`${state} permission matrix across every clinician route`, async () => {
    role = state === 'anonymous' ? 'PUBLIC' : state;
    if (state !== 'anonymous') auth = authenticated();
    await mount(clinicianRoutes[0][0]);
    for (const [path, label] of clinicianRoutes) {
      await navigate(path);
      const expected =
        state === 'anonymous'
          ? 'Clinical Decision Support'
          : state === 'PUBLIC'
            ? 'Forbidden'
            : label;
      await waitFor(() => pageText() === expected);
      assert.equal(
        router.state.location.pathname,
        state === 'anonymous' ? '/calculators' : path,
      );
    }
    assert.equal(requests.length, state === 'anonymous' ? 0 : 1);
    assert.equal(trainingRequests.length, state === 'CLINICIAN' ? 1 : 0);
    assert.equal(loginCalls, 0);
    assert.equal(silentCalls, 0);
  });
}

const calculator = {
  id: '953bc1cf-de85-4467-a876-7fa341e8ac6c',
  name: 'IBCS',
  calculatorVersionId: 'e26144ba-a1eb-4c91-8096-b2c182bba3cb',
  version: 3,
  modelVersionId: '1cda36d7-1881-4db3-991b-e27cc5570f2a',
};

test('calculator loading is announced, and leaving the page cancels the request', async () => {
  publicTransport = () => new Promise(() => {});
  await mount('/calculators');
  assert.ok(container.querySelector('[aria-label="Loading calculators"]'));
  assert.equal(container.querySelector('button[type="submit"]').disabled, true);
  assert.equal(publicRequests[0].headers.get('Authorization'), undefined);
  const signal = publicRequests[0].signal;
  await navigate('/results/previous');
  assert.equal(signal.aborted, true);
});

test('empty publications disable both selection and Start', async () => {
  await mount('/calculators');
  await waitFor(() => container.textContent.includes('No published calculators are currently available.'));
  assert.equal(container.querySelector('[role="combobox"]').disabled, true);
  assert.equal(container.querySelector('button[type="submit"]').disabled, true);
  assert.equal(publicRequests.length, 1);
  assert.equal(loginCalls, 0);
});

for (const failure of ['request', 'validation']) {
  test(`calculator ${failure} error is safe and Retry recovers`, async () => {
    publicTransport = async (config) => response(config, failure === 'request' ? 503 : 200, failure === 'request' ? { secret: 'do not display' } : [{ ...calculator, version: 0 }]);
    await mount('/calculators');
    await waitFor(() => !!container.querySelector('[role="alert"]'));
    assert.ok(container.textContent.includes('Failed to load calculators. Please try again.'));
    assert.equal(container.textContent.includes('do not display'), false);
    assert.equal(container.querySelector('button[type="submit"]').disabled, true);
    assert.equal(publicRequests.length, 1);
    publicTransport = async (config) => response(config, 200, [calculator]);
    await act(async () => { [...container.querySelectorAll('button')].find((button) => button.textContent === 'Retry').click(); });
    await waitFor(() => !container.querySelector('[role="alert"]') && !container.querySelector('[role="combobox"]')?.disabled);
    assert.equal(publicRequests.length, 2);
    assert.equal(container.querySelector('button[type="submit"]').disabled, true);
  });
}

test('selecting a published calculator navigates with database version ID and model metadata', async () => {
  publicTransport = async (config) => response(config, 200, [calculator]);
  await mount('/calculators');
  await waitFor(() => !!container.querySelector('[role="combobox"]'));
  assert.ok(container.textContent.includes('Select a calculator'));
  assert.equal(container.querySelector('button[type="submit"]').disabled, true);
  await act(async () => { container.querySelector('[role="combobox"]').click(); });
  await waitFor(() => !!document.querySelector('[role="option"]'));
  const option = document.querySelector('[role="option"]');
  assert.ok(option.textContent.includes('IBCS v3'));
  await act(async () => { option.click(); });
  await waitFor(() => !container.querySelector('button[type="submit"]').disabled);
  await act(async () => { container.querySelector('button[type="submit"]').click(); });
  await waitFor(() => pageText() === 'Synthetic question?');
  assert.equal(router.state.location.pathname, `/calculators/${calculator.id}/versions/${calculator.calculatorVersionId}/questions/1`);
  assert.deepEqual(router.state.location.state, { modelVersionId: calculator.modelVersionId });
  assert.equal(loginCalls, 0);
});

test('root redirects to calculators with history replacement', async () => {
  await mount('/', ['/results/previous', '/']);
  await waitFor(() => router.state.location.pathname === '/calculators');
  await navigate(-1);
  assert.equal(router.state.location.pathname, '/results/previous');
});

test('anonymous clinician redirect also replaces history and never initiates login', async () => {
  await mount('/training', ['/results/previous', '/training']);
  await waitFor(() => router.state.location.pathname === '/calculators');
  await navigate(-1);
  assert.equal(router.state.location.pathname, '/results/previous');
  assert.equal(loginCalls, 0);
});

test('authentication initialization does not redirect a clinician prematurely', async () => {
  auth = { ...authenticated(), isLoading: true };
  role = 'CLINICIAN';
  await mount('/training');
  assert.equal(pageText(), '');
  assert.equal(router.state.location.pathname, '/training');
  assert.equal(requests.length, 0);
  auth = { ...auth, isLoading: false };
  await act(async () => {
    root.render(tree());
  });
  await waitFor(() => pageText() === 'Training runs');
  assert.equal(router.state.location.pathname, '/training');
  assert.equal(requests.length, 1);
});

test('pending application role renders no protected page and does not redirect', async () => {
  auth = authenticated();
  role = 'CLINICIAN';
  let release;
  transport = (config) =>
    new Promise((resolve) => {
      release = () =>
        resolve(
          response(config, 200, {
            id: 'b47cb33a-d888-4aa0-a34a-f452ef990e48',
            name: 'User',
            role,
          }),
        );
    });
  await mount('/calculators-management/c1/versions/v1/models/m1/edit');
  assert.equal(pageText(), '');
  assert.equal(
    router.state.location.pathname,
    '/calculators-management/c1/versions/v1/models/m1/edit',
  );
  await act(async () => {
    release();
  });
  await waitFor(() => pageText() === 'Model not found');
  assert.deepEqual(router.state.matches.at(-1).params, {
    id: 'c1',
    versionId: 'v1',
    modelId: 'm1',
  });
});

for (const status of [401, 403, 503]) {
  test(`role retrieval ${status} fails closed even when the identity claims CLINICIAN`, async () => {
    auth = authenticated();
    transport = async (config) => response(config, status, {});
    await mount('/training/new');
    await waitFor(() => pageText() === 'Forbidden');
    assert.equal(router.state.location.pathname, '/training/new');
    await navigate('/calculators');
    await waitFor(() => pageText() === 'Clinical Decision Support');
    assert.equal(requests.length, 1);
    assert.equal(loginCalls, 0);
    assert.equal(silentCalls, status === 401 ? 1 : 0);
  });
}

test('cached clinician data does not keep privileges after a background role lookup fails', async () => {
  auth = authenticated();
  role = 'CLINICIAN';
  await mount('/assessments');
  await waitFor(() => pageText() === 'Assessment history');
  transport = async (config) => response(config, 503, {});
  await act(async () => {
    await client.refetchQueries({ queryKey: ['auth', 'me'] });
  });
  await waitFor(() => pageText() === 'Forbidden');
});

test('an unrecognized backend role cannot grant clinician privileges', async () => {
  auth = authenticated();
  role = 'ADMIN';
  await mount('/assessments');
  await waitFor(() => pageText() === 'Forbidden');
  assert.equal(requests.length, 1);
  assert.equal(loginCalls, 0);
});

test('sign-out immediately denies a protected route despite previously cached clinician data', async () => {
  auth = authenticated();
  role = 'CLINICIAN';
  await mount('/training');
  await waitFor(() => pageText() === 'Training runs');
  auth = { ...auth, isAuthenticated: false, user: null };
  await act(async () => {
    root.render(tree());
  });
  await waitFor(() => pageText() === 'Clinical Decision Support');
  assert.equal(router.state.location.pathname, '/calculators');
  assert.equal(requests.length, 1);
});

test('a 404 application account is ensured once before granting verified clinician access', async () => {
  auth = authenticated();
  role = 'CLINICIAN';
  transport = async (config) =>
    response(
      config,
      config.method === 'get' ? 404 : 200,
      config.method === 'get'
        ? {}
        : { id: 'b47cb33a-d888-4aa0-a34a-f452ef990e48', name: 'User', role },
    );
  await mount('/training/new');
  await waitFor(() => pageText() === 'Training configuration');
  await navigate('/training/t1');
  await waitFor(() => pageText() === 'Training not found');
  assert.deepEqual(
    requests.map((r) => [r.method, r.url]),
    [
      ['get', '/auth/me'],
      ['post', '/auth/ensure'],
    ],
  );
});

test('OIDC callback is independent of role lookup and guard, even during authentication initialization', async () => {
  auth = { ...authenticated(), isLoading: true };
  await mount('/auth/callback?code=synthetic-code&state=synthetic-state');
  assert.equal(pageText(), '');
  assert.equal(router.state.location.pathname, '/auth/callback');
  assert.equal(requests.length, 0);
  assert.equal(loginCalls, 0);
});

test('unknown and excluded top-level routes show Not Found', async () => {
  await mount('/unknown');
  for (const path of [
    '/unknown',
    '/login',
    '/home',
    '/dashboard',
    '/calculator',
    '/calculator/c1/run',
    '/calculators/c1/run',
    '/questionnaires',
    '/models',
    '/notifications',
  ]) {
    await navigate(path);
    assert.equal(pageText(), 'Not Found');
  }
  assert.equal(requests.length, 0);
});

test('post-login destination preserves safe returnTo and falls back to calculators', () => {
  const origin = 'http://127.0.0.1:5173';
  for (const state of [
    undefined,
    null,
    {},
    { returnTo: '/' },
    { returnTo: '//evil.example/' },
    { returnTo: 'https://evil.example/' },
    { returnTo: '/auth/callback?code=old' },
  ]) {
    assert.equal(
      getPostLoginDestination(state, origin),
      `${origin}/calculators`,
    );
  }
  assert.equal(
    getPostLoginDestination(
      { returnTo: '/assessments/a1?view=details#feedback' },
      origin,
    ),
    `${origin}/assessments/a1?view=details#feedback`,
  );
});

for (const state of ['anonymous', 'PUBLIC', 'CLINICIAN']) {
  test(`${state} safely returns direct valid question URLs without a workflow to selection`, async () => {
    role = state === 'anonymous' ? 'PUBLIC' : state;
    if (state !== 'anonymous') auth = authenticated();
    const path = '/calculators/' + calculatorId + '/versions/' + versionId + '/questions/1';
    assert.equal(matchRoutes(routes, path).at(-1).route.element.type, CalculatorQuestionPage);
    await mount(path);
    await waitFor(() => router.state.location.pathname === '/calculators');
    assert.equal(questionnaireRequests.length, 0);
    assert.equal(requests.length, state === 'anonymous' ? 0 : 1);
  });
}

for (const state of ['anonymous', 'PUBLIC', 'CLINICIAN']) {
  test(`${state} switches to the focused shell and back without another user lookup`, async () => {
    role = state === 'anonymous' ? 'PUBLIC' : state;
    if (state !== 'anonymous') auth = authenticated();
    await mount('/calculators');
    await waitFor(() => !!container.querySelector('[data-layout]'));
    assert.equal(container.querySelector('[data-layout]').dataset.layout, state === 'CLINICIAN' ? 'clinician' : 'public');
    assert.equal(!!container.querySelector('[aria-label="Main navigation"]'), state === 'CLINICIAN');
    if (state !== 'CLINICIAN') {
      assert.ok([...container.querySelectorAll('button')].some((button) => button.textContent === (state === 'anonymous' ? 'Sign in' : 'Sign out')));
      assert.equal(container.querySelectorAll('nav').length, 0);
    }
    await navigate('/calculators/c1/versions/v1/questions/1');
    assert.equal(container.querySelector('[data-layout]').dataset.layout, 'focused');
    assert.equal(container.querySelectorAll('nav').length, 0);
    assert.equal(container.querySelector('[aria-label="Choose theme"]'), null);
    assert.equal(container.querySelector('[aria-label="Notifications (coming soon)"]'), null);
    const links = [...container.querySelectorAll('a')];
    assert.deepEqual(links.map((link) => link.textContent.trim()), ['Return to calculators']);
    assert.equal(container.querySelector('header span').textContent, 'CDSS');
    await act(async () => { links[0].click(); });
    await waitFor(() => router.state.location.pathname === '/calculators');
    await navigate('/results/a1');
    assert.equal(container.querySelector('[data-layout]').dataset.layout, state === 'CLINICIAN' ? 'clinician' : 'public');
    assert.equal(requests.length, state === 'anonymous' ? 0 : 1);
    assert.equal(loginCalls, 0);
  });
}

test('navigation is segment-aware and assigns results to Calculators', () => {
  for (const [path, href] of [
    ['/calculators', '/calculators'],
    ['/results/a1', '/calculators'],
    ['/calculators-management/c1/versions/v1/models/m1/edit', '/calculators-management'],
    ['/assessments/a1', '/assessments'],
    ['/training/new', '/training'],
    ['/training/t1', '/training'],
  ]) {
    assert.deepEqual(clinicianNavigation.filter((item) => isNavigationItemActive(item, path)).map((item) => item.href), [href]);
  }
  assert.equal(clinicianNavigation.some((item) => isNavigationItemActive(item, '/calculators-management-other')), false);
});

test('desktop sidebar links, active state, collapse and expansion work', async () => {
  auth = authenticated();
  role = 'CLINICIAN';
  await mount('/calculators');
  await waitFor(() => !!container.querySelector('[aria-label="Main navigation"]'));
  const nav = () => container.querySelector('[aria-label="Main navigation"]');
  assert.equal(nav().querySelectorAll('a').length, 4);
  for (const item of clinicianNavigation) {
    await act(async () => { nav().querySelector(`a[href="${item.href}"]`).click(); });
    await waitFor(() => router.state.location.pathname === item.href);
    assert.equal(nav().querySelector('[aria-current="page"]').getAttribute('href'), item.href);
  }
  const toggle = container.querySelector('[data-sidebar="trigger"]');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  await act(async () => { toggle.click(); });
  assert.equal(container.querySelector('[data-slot="sidebar"]').dataset.state, 'collapsed');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  await act(async () => { toggle.click(); });
  assert.equal(container.querySelector('[data-slot="sidebar"]').dataset.state, 'expanded');
  assert.equal(container.querySelector('[data-sidebar="footer"]'), null);
  assert.equal([...container.querySelectorAll('button')].some((button) => button.textContent.includes('Sign out')), false);
  await act(async () => { container.querySelector('[aria-label="Account menu"]').click(); });
  await waitFor(() => !!document.querySelector('[role="menu"]'));
  const menu = document.querySelector('[role="menu"]');
  assert.ok(menu.textContent.includes('User'));
  assert.ok(menu.textContent.includes('CLINICIAN'));
  assert.ok(menu.textContent.includes('Sign out'));
  assert.equal(requests.length, 1);
});

test('mobile uses bottom links and account menu without a sidebar or drawer', async () => {
  window.innerWidth = 390;
  auth = authenticated();
  role = 'CLINICIAN';
  await mount('/training/t1');
  await waitFor(() => !!container.querySelector('[data-layout="clinician"]'));
  assert.equal(container.querySelector('[data-slot="sidebar"]'), null);
  assert.equal(container.querySelector('[data-slot="sheet-content"]'), null);
  const nav = container.querySelector('[aria-label="Mobile navigation"]');
  assert.deepEqual([...nav.querySelectorAll('a')].map((link) => link.textContent), ['Calculators', 'Manage', 'Assessments', 'Training']);
  assert.equal(nav.querySelector('[aria-current="page"]').getAttribute('href'), '/training');
  await act(async () => { nav.querySelector('a[href="/assessments"]').click(); });
  assert.equal(router.state.location.pathname, '/assessments');
  await act(async () => { container.querySelector('[aria-label="Account menu"]').click(); });
  await waitFor(() => !!document.querySelector('[role="menu"]'));
  const menu = document.querySelector('[role="menu"]');
  assert.ok(menu.textContent.includes('User'));
  assert.ok(menu.textContent.includes('CLINICIAN'));
  assert.ok(menu.textContent.includes('Sign out'));
  assert.equal(container.querySelector('[aria-label="Notifications"]').disabled, false);
  await act(async () => { window.innerWidth = 1024; updateMedia(); });
  assert.ok(container.querySelector('[aria-label="Main navigation"]'));
  assert.equal(requests.length, 1);
});

test('public sign-in preserves the current location through the existing OIDC flow', async () => {
  let options;
  auth.signinRedirect = async (value) => { loginCalls++; options = value; };
  await mount('/results/a1?view=details#summary');
  await act(async () => { [...container.querySelectorAll('button')].find((button) => button.textContent === 'Sign in').click(); });
  assert.equal(loginCalls, 1);
  assert.deepEqual(options, { state: { returnTo: '/results/a1?view=details#summary' } });
  assert.equal(requests.length, 0);
});

test('management table renders publication versions and leaves unpublished cells empty', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  const id = '66122e75-2bc8-4377-a782-df7600a11013';
  const item = { id, name: 'Clinical score', publicModelVersionId: null, publication: null,
    createdAt: '2026-12-08T12:00:00Z', updatedAt: '2026-12-08T12:00:00Z', createdBy: id, updatedBy: id };
  managementTransport = async config => response(config, 200, {
    items: [item, { ...item, id: '76122e75-2bc8-4377-a782-df7600a11013', name: 'Published score', publicModelVersionId: id,
      publication: { modelVersionId: id, modelVersion: 3, calculatorVersionId: id, version: 2 } }],
    total: 2, page: 1, pageSize: 10, totalPages: 1, counts: { all: 2, published: 1, unpublished: 1 },
  });
  await mount('/calculators-management');
  await waitFor(() => container.querySelectorAll('tbody tr').length === 2);
  assert.equal(pageText(), 'Calculators management');
  assert.deepEqual([...container.querySelectorAll('table:not(.sr-only) th')].map(el => el.textContent), ['Calculator', 'Publication', 'Questionnaire', 'Model', 'Updated']);
  const rows = container.querySelectorAll('tbody tr');
  assert.deepEqual([...rows[0].querySelectorAll('td')].slice(1, 4).map(el => el.textContent), ['', '', '']);
  assert.deepEqual([...rows[1].querySelectorAll('td')].slice(1, 4).map(el => el.textContent), ['Published', 'v2', 'v3']);
  assert.ok(rows[1].querySelector('.text-green-600'));
  assert.ok(rows[0].querySelector('time[datetime="2026-12-08T12:00:00Z"]'));
  assert.ok(container.querySelector('[data-slot="table-container"]').classList.contains('overflow-x-auto'));
  assert.equal(requests.length, 1, 'reuse the role lookup from the guard');
});

test('management filters, sorting and pagination send backend query parameters', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  managementTransport = async config => response(config, 200, {
    items: [], total: 21, page: config.params.page, pageSize: config.params.pageSize,
    totalPages: 3, counts: { all: 31, published: 21, unpublished: 10 },
  });
  await mount('/calculators-management');
  await waitFor(() => container.querySelector('[aria-label="Next page"]')?.disabled === false);
  assert.equal(managementRequests.at(-1).params.sortBy, 'updatedAt');
  await act(async () => container.querySelector('[aria-label="Next page"]').click());
  await waitFor(() => managementRequests.at(-1).params.page === 2);
  await waitFor(() => [...container.querySelectorAll('[aria-pressed]')].some(el => el.textContent === 'Published21'));
  await act(async () => [...container.querySelectorAll('[aria-pressed]')].find(el => el.textContent === 'Published21').click());
  await waitFor(() => managementRequests.at(-1).params.publication === 'published');
  assert.equal(managementRequests.at(-1).params.page, 1);
  await act(async () => container.querySelector('th button').click());
  await waitFor(() => managementRequests.at(-1).params.sortBy === 'name');
  assert.equal(managementRequests.at(-1).params.sortOrder, 'asc');
  await act(async () => container.querySelector('th button').click());
  await waitFor(() => managementRequests.at(-1).params.sortOrder === 'desc');
  const input = container.querySelector('[aria-label="Search calculators"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, '  Heart  ');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await waitFor(() => managementRequests.at(-1).params.search === 'Heart');
  assert.equal(managementRequests.at(-1).params.page, 1);
  await waitFor(() => container.querySelector('[aria-label="Publication filters"]').textContent.includes('All31'));
  assert.match(container.querySelector('[aria-label="Publication filters"]').textContent, /All31/);
});

test('management shows backend errors and retries the list', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let failed = true;
  managementTransport = async config => failed
    ? response(config, 403, { message: 'Forbidden' })
    : response(config, 200, { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0, counts: { all: 0, published: 0, unpublished: 0 } });
  await mount('/calculators-management');
  await waitFor(() => !!container.querySelector('[role="alert"]'));
  assert.match(container.querySelector('[role="alert"]').textContent, /Forbidden/);
  failed = false;
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Try again').click());
  await waitFor(() => container.textContent.includes('No calculators yet.'));
});

test('new calculator keeps the name after field validation fails and supports retry', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let failSave = true;
  const id = '66122e75-2bc8-4377-a782-df7600a11013';
  const listTransport = managementTransport;
  managementTransport = async config => {
    if (config.method !== 'post') return listTransport(config);
    if (failSave) return response(config, 400, { field: 'name', message: 'Choose another name.' });
    return response(config, 201, { id, name: 'New score', publicModelVersionId: null, publication: null, versions: [], createdAt: '2026-12-08T12:00:00Z', updatedAt: '2026-12-08T12:00:00Z', createdBy: id, updatedBy: id });
  };
  await mount('/calculators-management');
  await waitFor(() => container.textContent.includes('No calculators yet.'));
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'New calculator').click());
  const input = document.querySelector('#calculator-name');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'New score');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await waitFor(() => document.body.textContent.includes('Choose another name.'));
  assert.equal(input.value, 'New score');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  failSave = false;
  await act(async () => input.closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await waitFor(() => router.state.location.pathname === `/calculators-management/${id}`);
  await waitFor(() => document.body.textContent.includes('Calculator created.'));
});

async function changeInput(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

async function changeTextarea(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

function editorFixture() {
  return { ...versionFixture(), status: 'DRAFT', modelVersions: [],
    questions: [
      { id: calculatorId, prompt: 'First question', type: 'YES_NO', position: 1, options: [] },
      { id: modelId, prompt: 'Choose symptoms', type: 'SINGLE_SELECT', position: 2, options: [
        { id: calculatorId, label: 'Cough', position: 1 },
        { id: modelId, label: 'Fever', position: 2 },
      ] },
    ], decisionOptions: [{ id: versionId, label: 'Review required', position: 1 }] };
}

function mockEditor(initial = editorFixture(), failConfirm = false) {
  let value = initial;
  managementTransport = async config => {
    if (config.url.endsWith('/questionnaire') && config.method === 'put') {
      const body = JSON.parse(config.data);
      const withId = item => ({ ...item, id: item.id ?? crypto.randomUUID() });
      value = { ...value, questions: body.questions.map(item => ({ ...withId(item), options: item.options.map(withId) })), decisionOptions: body.decisionOptions.map(withId) };
      return response(config, 200, value);
    }
    if (config.url.endsWith('/confirm')) {
      if (failConfirm) return response(config, 409, { message: 'Confirmation failed. Try again.' });
      value = { ...value, status: 'READY' };
      return response(config, 200, value);
    }
    return response(config, 200, config.url.includes('/versions/') ? value : { ...detailFixture(), versions: [value] });
  };
}

test('questionnaire editor saves a draft with preserved IDs and continuous positions after removing a question', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockEditor();
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}/edit`);
  await waitFor(() => !!container.querySelector('textarea'));
  assert.equal(container.querySelector('[aria-label="breadcrumb"]'), null);
  await act(async () => container.querySelector('[aria-label="Remove question 1"]').click());
  await changeTextarea(container.querySelector('textarea'), 'Updated prompt');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Save as draft').click());
  await waitFor(() => router.state.location.pathname === `/calculators-management/${calculatorId}/versions/${versionId}`);
  const body = JSON.parse(managementRequests.find(config => config.method === 'put').data);
  assert.deepEqual(body.questions, [{ ...editorFixture().questions[1], prompt: 'Updated prompt', position: 1 }]);
  assert.deepEqual(body.decisionOptions, editorFixture().decisionOptions);
  assert.equal(managementRequests.some(config => config.url.endsWith('/confirm')), false);
});

test('questionnaire editor blocks incomplete confirmation and saves before confirming valid content', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockEditor();
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}/edit`);
  await waitFor(() => !!container.querySelector('textarea'));
  await act(async () => container.querySelector('[aria-label="Remove question 2 option 2"]').click());
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Confirm').click());
  assert.ok(container.textContent.includes('Add at least two options.'));
  assert.equal(managementRequests.some(config => config.method === 'put'), false);
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Add option').click());
  await changeInput(container.querySelector('[aria-label="Question 2 option 2"]'), 'Fever');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Confirm').click());
  await waitFor(() => router.state.location.pathname === `/calculators-management/${calculatorId}/versions/${versionId}`);
  const writes = managementRequests.filter(config => config.method !== 'get');
  assert.ok(writes[0].url.endsWith('/questionnaire'));
  assert.ok(writes[1].url.endsWith('/confirm'));
  await waitFor(() => container.textContent.includes('Ready'));
});

test('questionnaire editor keeps newly saved IDs when retrying after confirmation failure', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockEditor(editorFixture(), true);
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}/edit`);
  await waitFor(() => !!container.querySelector('textarea'));
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Add question').click());
  await changeTextarea(container.querySelectorAll('textarea')[2], 'New question');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Confirm').click());
  await waitFor(() => container.textContent.includes('Confirmation failed. Try again.'));
  const savedId = container.querySelectorAll('textarea')[2].id.replace('prompt-', '');
  assert.ok(/^[0-9a-f-]{36}$/.test(savedId));
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Confirm').click());
  await waitFor(() => managementRequests.filter(config => config.method === 'put').length === 2);
  const writes = managementRequests.filter(config => config.method === 'put');
  assert.equal(JSON.parse(writes[0].data).questions[2].id, undefined);
  assert.equal(JSON.parse(writes[1].data).questions[2].id, savedId);
  await waitFor(() => container.textContent.includes('Confirmation failed. Try again.'));
});

test('questionnaire editor Cancel handles unsaved changes without writing and Ready versions cannot be edited', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockEditor();
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}/edit`);
  await waitFor(() => !!container.querySelector('textarea'));
  await changeTextarea(container.querySelector('textarea'), 'Unsaved prompt');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Cancel').click());
  await waitFor(() => !!document.querySelector('[role="dialog"]'));
  await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find(el => el.textContent === 'Keep editing').click());
  assert.equal(container.querySelector('textarea').value, 'Unsaved prompt');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Cancel').click());
  await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find(el => el.textContent === 'Discard changes').click());
  await waitFor(() => !router.state.location.pathname.endsWith('/edit'));
  assert.equal(managementRequests.some(config => config.method !== 'get'), false);
  mockEditor({ ...editorFixture(), status: 'READY' });
  client.clear();
  await navigate(`/calculators-management/${calculatorId}/versions/${versionId}/edit`);
  await waitFor(() => pageText() === 'Questionnaire v1 is Ready');
  assert.equal(container.querySelector('textarea'), null);
});
async function clickTab(label) {
  await act(async () => [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent === label).click());
}
async function selectOption(id, label) {
  await act(async () => document.querySelector(`#${id}`).click());
  await waitFor(() => [...document.querySelectorAll('[role="option"]')].some(el => el.textContent === label));
  await act(async () => [...document.querySelectorAll('[role="option"]')].filter(el => el.textContent === label).at(-1).click());
}

test('calculator details use breadcrumbs, lazy model loading and an empty questionnaire table', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  await mount(`/calculators-management/${calculatorId}`);
  await waitFor(() => pageText() === 'Clinical score');
  const breadcrumb = container.querySelector('[data-slot="breadcrumb"]');
  assert.equal(breadcrumb.querySelector('a').getAttribute('href'), '/calculators-management');
  assert.equal(breadcrumb.querySelector('[aria-current="page"]').textContent, 'Calculator: Clinical score');
  assert.ok(breadcrumb.classList.contains('md:block'));
  assert.ok(container.querySelector('a.md\\:hidden'));
  assert.equal(managementRequests.length, 1, 'models are not fetched before selecting a questionnaire');
  assert.equal(container.querySelector('#publication-model').disabled, true);
  assert.equal([...container.querySelectorAll('dt')].some(el=>el.textContent==='Publication'), false);
  await clickTab('Questionnaire');
  assert.match(container.querySelector('[role="tabpanel"]:not([hidden])').textContent, /No questionnaires yet/);
  assert.deepEqual([...container.querySelectorAll('table:not(.sr-only) th')].map(el => el.textContent), ['Version', 'Status', 'Publication', 'Model', 'Created', 'Updated', 'Actions']);
  assert.equal(container.querySelector('[aria-label="Search calculators"]'), null);
  assert.equal(container.querySelector('[aria-label="Next page"]'), null);
});

test('calculator name saves through the API, updates the title and preserves invalid input', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let calculator = detailFixture(); let fail = true;
  managementTransport = async config => {
    if (config.method === 'patch') {
      if (fail) return response(config, 400, { field: 'name', message: 'This name is unavailable.' });
      calculator = { ...calculator, ...JSON.parse(config.data) };
    }
    return response(config, 200, calculator);
  };
  await mount(`/calculators-management/${calculatorId}`);
  await waitFor(() => [...container.querySelectorAll('button')].some(el=>el.textContent==='Edit'));
  await act(async()=>[...container.querySelectorAll('button')].find(el=>el.textContent==='Edit').click());
  await waitFor(() => !!document.querySelector('#calculator-detail-name'));
  const input = document.querySelector('#calculator-detail-name');
  await changeInput(input, 'Updated score');
  await act(async () => input.closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await waitFor(() => document.body.textContent.includes('This name is unavailable.'));
  assert.equal(input.value, 'Updated score');
  fail = false;
  await act(async () => input.closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await waitFor(() => pageText() === 'Updated score');
  await waitFor(() => document.body.textContent.includes('Calculator name saved.'));
  assert.equal(container.querySelector('[aria-current="page"][data-slot="breadcrumb-page"]').textContent, 'Calculator: Updated score');
});

test('questionnaire publish dialog publishes a Ready model and updates the published model details', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let calculator = { ...detailFixture(), versions: [versionFixture()] };
  managementTransport = async config => {
    if (config.url.endsWith('/publication')) {
      calculator = { ...calculator, publicModelVersionId: modelId, publication: { calculatorVersionId: versionId, version: 1, modelVersionId: modelId, modelVersion: 1 } };
      return response(config, 200, calculator);
    }
    if (config.url.includes('/versions/')) return response(config, 200, { ...versionFixture(), questions: [], decisionOptions: [], modelVersions: [
      { id: modelId, calculatorVersionId: versionId, version: 1, status: 'READY', source: 'MANUAL', parentModelId: null, trainingRunId: null, ...audit },
      { id: calculatorId, calculatorVersionId: versionId, version: 2, status: 'DRAFT', source: 'MANUAL', parentModelId: null, trainingRunId: null, ...audit },
    ] });
    return response(config, 200, calculator);
  };
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}`);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  assert.equal(container.querySelector('dt')?.textContent, 'Status');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Publish').click());
  await waitFor(() => !!document.querySelector('[role="dialog"]'));
  const confirm = () => [...document.querySelectorAll('[role="dialog"] button')].find(el => el.textContent === 'Confirm');
  assert.equal(confirm().disabled, true);
  await act(async () => document.querySelector('#questionnaire-publish-model').click());
  await waitFor(() => !!document.querySelector('[role="option"][aria-disabled="true"]'));
  assert.equal([...document.querySelectorAll('[role="option"]')].find(el => el.textContent.startsWith('v2')).getAttribute('aria-disabled'), 'true');
  await act(async () => [...document.querySelectorAll('[role="option"]')].find(el => el.textContent.startsWith('v1')).click());
  await waitFor(() => !confirm().disabled);
  await act(async () => confirm().click());
  await waitFor(() => !document.querySelector('[role="dialog"]'));
  assert.deepEqual(JSON.parse(managementRequests.find(config => config.method === 'put').data), { modelVersionId: modelId });
  await waitFor(() => container.textContent.includes('Published model'));
  const published = [...container.querySelectorAll('dt')].find(el => el.textContent === 'Published model');
  assert.equal(published.nextElementSibling.textContent, 'v1');
});

test('draft questionnaire Edit links to the existing builder', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  managementTransport = async config => response(config, 200, config.url.includes('/versions/')
    ? { ...versionFixture(), status: 'DRAFT', questions: [], decisionOptions: [], modelVersions: [] }
    : detailFixture());
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}`);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  const edit = [...container.querySelectorAll('a')].find(el => el.textContent.trim() === 'Edit');
  assert.equal([...container.querySelectorAll('button')].some(el => el.textContent.includes('Duplicate as new draft')), false);
  assert.equal([...container.querySelectorAll('button')].some(el => el.textContent === 'Publish'), false);
  assert.equal(edit.getAttribute('href'), `/calculators-management/${calculatorId}/versions/${versionId}/edit`);
  await act(async () => edit.click());
  await waitFor(() => router.state.location.pathname.endsWith('/edit'));
});

test('questionnaire details confirm Draft only, keep failures retryable and use a text-only primary button', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let questionnaire = { ...editorFixture(), status: 'DRAFT' };
  let fail = true;
  managementTransport = async config => {
    if (config.url.endsWith('/confirm')) {
      if (fail) return response(config, 400, { message: 'Add a decision before confirming.' });
      questionnaire = { ...questionnaire, status: 'READY' };
      return response(config, 200, questionnaire);
    }
    return response(config, 200, config.url.includes('/versions/') ? questionnaire : detailFixture());
  };
  const path = `/calculators-management/${calculatorId}/versions/${versionId}`;
  const confirm = () => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === 'Confirm');
  await mount(path);
  await waitFor(() => !!confirm());
  assert.equal(confirm().previousElementSibling.textContent.trim(), 'Edit');
  assert.equal(confirm().querySelector('svg'), null);
  assert.ok(confirm().className.includes('bg-primary'));
  await act(async () => confirm().click());
  await waitFor(() => document.body.textContent.includes('Add a decision before confirming.'));
  assert.ok(confirm());
  fail = false;
  await act(async () => confirm().click());
  await waitFor(() => !confirm());
  assert.equal(router.state.location.pathname, path);
  assert.ok(container.textContent.includes('Ready'));
});

test('Ready questionnaire details duplicate as a draft, handle failure and open the new editor', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  const draftId = '96122e75-2bc8-4377-a782-df7600a11013';
  let fail = true;
  let finish;
  const source = { ...editorFixture(), status: 'READY' };
  const draft = { ...source, id: draftId, version: 2, status: 'DRAFT' };
  managementTransport = async config => {
    if (config.method === 'post') {
      if (fail) return response(config, 409, { message: 'Please try again.' });
      await new Promise(resolve => { finish = resolve; });
      return response(config, 201, draft);
    }
    if (config.url.includes('/versions/')) return response(config, 200, config.url.endsWith(draftId) ? draft : source);
    return response(config, 200, { ...detailFixture(), versions: [source] });
  };
  const details = `/calculators-management/${calculatorId}/versions/${versionId}`;
  await mount(details);
  const button = () => [...container.querySelectorAll('button')].find(el => el.textContent.includes('Duplicate as new draft'));
  await waitFor(() => !!button());
  await act(async () => button().click());
  await waitFor(() => document.body.textContent.includes('Questionnaire could not be duplicated.'));
  assert.equal(router.state.location.pathname, details);
  assert.equal(button().disabled, false);
  fail = false;
  await act(async () => button().click());
  await waitFor(() => !!finish);
  await waitFor(() => [...container.querySelectorAll('button')].some(el => el.textContent.includes('Duplicating')));
  const pending = [...container.querySelectorAll('button')].find(el => el.textContent.includes('Duplicating'));
  assert.equal(pending.disabled, true);
  await act(async () => pending.click());
  assert.equal(managementRequests.filter(config => config.method === 'post').length, 2);
  await act(async () => finish());
  await waitFor(() => router.state.location.pathname === `/calculators-management/${calculatorId}/versions/${draftId}/edit`);
  await waitFor(() => pageText() === 'Edit questionnaire v2');
  assert.deepEqual(JSON.parse(managementRequests.filter(config => config.method === 'post').at(-1).data), { sourceVersionId: versionId });
  assert.equal(container.querySelector('textarea').value, source.questions[0].prompt);
});

test('questionnaire table duplicates only Ready versions and creates empty drafts', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  const draftId = '96122e75-2bc8-4377-a782-df7600a11013';
  const calculator = { ...detailFixture(), versions: [versionFixture(), { ...versionFixture(), id: draftId, version: 2, status: 'DRAFT' }] };
  managementTransport = async config => config.method === 'post'
    ? response(config, 201, { ...versionFixture(), id: draftId, status: 'DRAFT', version: 3, questions: [], decisionOptions: [], modelVersions: [] })
    : response(config, 200, calculator);
  await mount(`/calculators-management/${calculatorId}`);
  await waitFor(() => pageText() === calculator.name);
  await clickTab('Questionnaire');
  await act(async () => container.querySelector('[aria-label="Actions for questionnaire v2"]').click());
  await waitFor(() => !!document.querySelector('[role="menuitem"]'));
  assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map(item => item.textContent), ['Edit']);
  assert.equal(document.querySelector('[role="menuitem"]').getAttribute('href'), `/calculators-management/${calculatorId}/versions/${draftId}/edit`);
  await act(async () => document.querySelector('[role="menuitem"]').click());
  await waitFor(() => router.state.location.pathname.endsWith(`/versions/${draftId}/edit`));
  assert.equal(managementRequests.some(config => config.method === 'post'), false);
  await navigate(`/calculators-management/${calculatorId}`);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  await clickTab('Questionnaire');
  await act(async () => container.querySelector('[aria-label="Actions for questionnaire v1"]').click());
  await waitFor(() => !!document.querySelector('[role="menuitem"]'));
  assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map(item => item.textContent), ['Duplicate questionnaire']);
  assert.equal(document.querySelectorAll('[role="menuitem"] svg').length, 0);
  await act(async () => document.querySelector('[role="menuitem"]').click());
  await waitFor(() => router.state.location.pathname.endsWith(`/versions/${draftId}/edit`));
  assert.deepEqual(JSON.parse(managementRequests.find(config => config.method === 'post').data), { sourceVersionId: versionId });
  await navigate(`/calculators-management/${calculatorId}`);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  await clickTab('Questionnaire');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'New questionnaire').click());
  await waitFor(() => router.state.location.pathname.endsWith(`/versions/${draftId}/edit`));
  assert.deepEqual(JSON.parse(managementRequests.filter(config => config.method === 'post').at(-1).data), {});
});

test('details distinguish Forbidden and missing calculators and allow retry after failure', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let status = 403;
  managementTransport = async config => response(config, status, status === 200 ? detailFixture() : { message: 'Cannot load calculator.' });
  await mount(`/calculators-management/${calculatorId}`);
  await waitFor(() => container.querySelector('[role="alert"]')?.textContent.includes('Forbidden'));
  status = 200;
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Try again').click());
  await waitFor(() => pageText() === 'Clinical score');
  status = 404;
  await navigate(`/calculators-management/${versionId}`);
  await waitFor(() => pageText() === 'Calculator not found');
});

test('theme menu persists Light/Dark/System and responds to operating-system changes', async () => {
  await mount('/calculators');
  async function chooseTheme(label) {
    await act(async () => { container.querySelector('[aria-label="Choose theme"]').click(); });
    await waitFor(() => !!document.querySelector('[role="menuitemradio"]'));
    const item = [...document.querySelectorAll('[role="menuitemradio"]')].find((element) => element.textContent.trim() === label);
    await act(async () => { item.click(); });
  }
  await chooseTheme('Dark');
  assert.equal(window.localStorage.getItem('theme'), 'dark');
  assert.ok(document.documentElement.classList.contains('dark'));
  await chooseTheme('Light');
  assert.equal(window.localStorage.getItem('theme'), 'light');
  assert.ok(document.documentElement.classList.contains('light'));
  await chooseTheme('System');
  assert.equal(window.localStorage.getItem('theme'), 'system');
  await act(async () => { systemDark = true; updateMedia(); });
  assert.ok(document.documentElement.classList.contains('dark'));
  await act(async () => { systemDark = false; updateMedia(); });
  assert.ok(document.documentElement.classList.contains('light'));
});

test('model details show metadata, breadcrumbs and scoring matched by ID in questionnaire order', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  const extraId = '96122e75-2bc8-4377-a782-df7600a11013';
  const model = { ...modelFixture(), parentModelId: extraId, questionRules: [...modelFixture().questionRules].reverse() };
  const questionnaire = { ...editorFixture(), status: 'READY', modelVersions: [model, { ...model, id: extraId, version: 3 }],
    questions: [...editorFixture().questions, { id: extraId, position: 3, prompt: 'Any severe symptom?', type: 'MULTI_SELECT', options: [{ id: extraId, position: 1, label: 'Dehydration' }] }] };
  model.questionRules.push({ questionId: extraId, weight: '0', scoringMethod: 'ANY_SELECTED', optionRules: [] });
  managementTransport = async config => response(config, 200, config.url.includes('/models/') ? model : config.url.includes('/versions/') ? questionnaire : { ...detailFixture(), publication: { calculatorVersionId: versionId, version: 1, modelVersionId: modelId, modelVersion: 1 } });
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}`);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  assert.equal(pageText(), 'Model v1');
  assert.ok(container.querySelector('[aria-label="breadcrumb"]').textContent.includes('Model: v1'));
  const basedOn = [...container.querySelectorAll('dt')].find(el => el.textContent === 'Based on').nextElementSibling.querySelector('a');
  assert.equal(basedOn.textContent, 'v3');
  assert.ok(basedOn.getAttribute('href').endsWith(`/models/${extraId}`));
  assert.ok(container.textContent.includes('Published'));
  assert.equal([...container.querySelectorAll('button')].some(el => el.textContent === 'Publish'), false);
  assert.deepEqual([...container.querySelectorAll('[role="tab"]')].map(el => el.textContent), ['Overview', 'Statistics']);
  const section = container.querySelector('[aria-labelledby="model-questions-heading"]');
  const rows = [...section.querySelector('ol').children];
  assert.ok(rows[0].textContent.includes('First question'));
  assert.ok(rows[0].textContent.includes('60%'));
  assert.ok(rows[1].textContent.includes('40%'));
  assert.deepEqual([...rows[1].querySelectorAll('tbody tr')].map(row => row.textContent), ['Cough100%', 'Fever0%']);
  assert.ok(rows[2].textContent.includes('Any selected'));
  assert.equal(rows[2].querySelector('table'), null);
  assert.ok(rows[2].textContent.includes('Dehydration'));
  const decisions = container.querySelector('[aria-label="Decision thresholds"]');
  assert.equal(decisions.tagName, 'OL');
  assert.ok(decisions.textContent.includes('Review required'));
  assert.ok(decisions.textContent.includes('Minimum score: 0'));
});

test('Draft models show Edit and missing scoring without duplicate or publish; trained Ready models cannot duplicate', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let model = { ...modelFixture(), status: 'DRAFT', questionRules: [], decisionRules: [] };
  managementTransport = async config => response(config, 200, config.url.includes('/models/') ? model : config.url.includes('/versions/') ? { ...editorFixture(), status: 'READY' } : detailFixture());
  const path = `/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}`;
  await mount(path);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  assert.equal([...container.querySelectorAll('a')].find(el => el.textContent.trim() === 'Edit').getAttribute('href'), `${path}/edit`);
  const confirmButton = [...container.querySelectorAll('button')].find(el => el.textContent.trim() === 'Confirm');
  assert.ok(confirmButton);
  assert.equal(confirmButton.querySelector('svg'), null);
  assert.equal(confirmButton.previousElementSibling.textContent.trim(), 'Edit');
  assert.ok(confirmButton.className.includes('bg-primary'));
  assert.equal([...container.querySelectorAll('button')].some(el => /Publish|Duplicate/.test(el.textContent)), false);
  assert.ok(container.textContent.includes('Scoring not configured'));
  assert.ok(container.querySelector('[aria-label="Decision thresholds"]').textContent.includes('Not configured'));
  model = { ...model, status: 'READY', source: 'TRAINING', trainingRunId: calculatorId };
  await act(async () => { await client.invalidateQueries(); });
  await waitFor(() => container.textContent.includes('View training run'));
  assert.equal([...container.querySelectorAll('button')].some(el => el.textContent.trim() === 'Confirm'), false);
  await clickTab('Overview');
  assert.equal([...container.querySelectorAll('button')].some(el => el.textContent.includes('Duplicate as new draft')), false);
  assert.ok(container.querySelector(`a[href="/training/${calculatorId}"]`));
});

test('model details confirm a draft, prevent duplicate submissions and retain the page on failure', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let model = { ...modelFixture(), status: 'DRAFT' };
  let fail = true;
  let release;
  managementTransport = async config => {
    if (config.url.endsWith('/confirm')) {
      if (fail) return response(config, 400, { message: 'Weights must total 100%.' });
      await new Promise(resolve => { release = resolve; });
      model = { ...model, status: 'READY' };
      return response(config, 200, model);
    }
    return response(config, 200, config.url.includes('/models/') ? model : config.url.includes('/versions/') ? { ...editorFixture(), status: 'READY' } : detailFixture());
  };
  const path = `/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}`;
  const button = () => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === 'Confirm');
  await mount(path);
  await waitFor(() => !!button());
  await act(async () => button().click());
  await waitFor(() => document.body.textContent.includes('Weights must total 100%.'));
  assert.equal(router.state.location.pathname, path);
  assert.ok(button());
  fail = false;
  await act(async () => { button().click(); button()?.click(); });
  await waitFor(() => !!release);
  await waitFor(() => [...container.querySelectorAll('button')].some(el => el.textContent === 'Confirming...'));
  assert.ok([...container.querySelectorAll('button')].find(el => el.textContent === 'Confirming...').disabled);
  assert.equal(managementRequests.filter(config => config.url.endsWith('/confirm')).length, 2);
  await act(async () => release());
  await waitFor(() => !button() && container.textContent.includes('Ready'));
  assert.equal(router.state.location.pathname, path);
  assert.ok(container.textContent.includes('Ready'));
});

test('model duplicate remains a placeholder without requests or navigation', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  managementTransport = async config => response(config, 200, config.url.includes('/models/') ? modelFixture() : config.url.includes('/versions/') ? { ...editorFixture(), status: 'READY' } : detailFixture());
  const path = `/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}`;
  await mount(path);
  const button = () => [...container.querySelectorAll('button')].find(el => el.textContent.includes('Duplicate as new draft'));
  await waitFor(() => !!button());
  await act(async () => button().click());
  assert.equal(router.state.location.pathname, path);
  assert.equal(managementRequests.some(config => config.method !== 'get'), false);
});

test('model Publish confirms the current model, preserves errors and refreshes publication', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let calculator = detailFixture();
  let fail = true;
  managementTransport = async config => {
    if (config.url.endsWith('/publication')) {
      if (fail) return response(config, 409, { message: 'Model is no longer Ready.' });
      calculator = { ...calculator, publicModelVersionId: modelId, publication: { calculatorVersionId: versionId, version: 1, modelVersionId: modelId, modelVersion: 1 } };
      return response(config, 200, calculator);
    }
    return response(config, 200, config.url.includes('/models/') ? modelFixture() : config.url.includes('/versions/') ? { ...editorFixture(), status: 'READY' } : calculator);
  };
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}`);
  const publish = () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Publish');
  await waitFor(() => !!publish());
  await act(async () => publish().click());
  await waitFor(() => !!document.querySelector('[role="dialog"]'));
  const confirm = () => [...document.querySelectorAll('[role="dialog"] button')].find(el => el.textContent === 'Confirm');
  await act(async () => confirm().click());
  await waitFor(() => document.querySelector('[role="dialog"] [role="alert"]')?.textContent.includes('Model is no longer Ready.'));
  assert.equal(publish().textContent, 'Publish');
  await waitFor(() => !confirm().disabled);
  fail = false;
  await act(async () => confirm().click());
  await waitFor(() => !document.querySelector('[role="dialog"]'));
  await waitFor(() => container.textContent.includes('Published'));
  assert.equal(publish(), undefined);
  assert.deepEqual(JSON.parse(managementRequests.filter(config => config.method === 'put').at(-1).data), { modelVersionId: modelId });
});

test('model details handle invalid IDs, missing models, access errors and retry', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let status = 403;
  managementTransport = async config => config.url.includes('/models/') ? response(config, status, status === 200 ? modelFixture() : { message: 'Model unavailable.' }) : response(config, 200, config.url.includes('/versions/') ? { ...editorFixture(), status: 'READY' } : detailFixture());
  await mount('/calculators-management/c1/versions/v1/models/m1');
  await waitFor(() => pageText() === 'Model not found');
  assert.equal(pageText(), 'Model not found');
  assert.equal(managementRequests.length, 0);
  const path = `/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}`;
  await navigate(path);
  await waitFor(() => container.querySelector('[role="alert"]')?.textContent.includes('Forbidden'));
  status = 200;
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Try again').click());
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  status = 404;
  await navigate(path.replace(modelId, calculatorId));
  await waitFor(() => pageText() === 'Model not found');
});

function mockRelativeModelEditor({ failSave = false, failConfirm = false, initial = { ...modelFixture(), status: 'DRAFT', questionRules: modelFixture().questionRules.map(rule => rule.scoringMethod === 'SINGLE_OPTION' ? { ...rule, optionRules: [{ questionOptionId: calculatorId, weight: '25' }, { questionOptionId: modelId, weight: '75' }] } : rule) } } = {}) {
  let model = initial;
  managementTransport = async config => {
    if (config.url.endsWith('/scoring')) {
      if (failSave) return response(config, 409, { message: 'Scoring could not be saved.' });
      model = { ...model, ...JSON.parse(config.data) };
      return response(config, 200, model);
    }
    if (config.url.endsWith('/confirm')) {
      if (failConfirm) return response(config, 409, { message: 'Confirmation could not be completed.' });
      model = { ...model, status: 'READY' };
      return response(config, 200, model);
    }
    return response(config, 200, config.url.includes('/models/') ? model : config.url.includes('/versions/') ? { ...editorFixture(), status: 'READY', modelVersions: [model] } : detailFixture());
  };
}
const modelEditPath = () => `/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}/edit`;

function editorButton(label) { return [...container.querySelectorAll('button')].find(el => el.textContent === label); }

test('relative question mode replaces percentage inputs with text and references a question without changing proportions', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockRelativeModelEditor();
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector(`#weight-${calculatorId}`));
  await act(async () => container.querySelector('[role="switch"][aria-label="Relative question weights"]').click());
  assert.equal(container.querySelector(`#weight-${calculatorId}`), null);
  assert.equal(container.querySelector(`#relative-question-${calculatorId}`).value, '60.00');
  await act(async () => container.querySelector('[aria-label="Use question 2 as reference"]').click());
  assert.equal(container.querySelector(`#relative-question-${calculatorId}`).value, '1.5');
  assert.equal(container.querySelector(`#relative-question-${modelId}`).value, '1');
  assert.equal(container.querySelector('output[aria-label="Question 1 percentage"]').textContent, '60%');
  await changeInput(container.querySelector(`#relative-question-${calculatorId}`), '0');
  assert.equal(container.querySelector('[aria-label="Use question 1 as reference"]').disabled, true);
  await changeInput(container.querySelector(`#relative-question-${calculatorId}`), '');
  assert.equal(container.querySelector('[aria-label="Use question 1 as reference"]').disabled, true);
  await act(async () => editorButton('Reset weights').click());
  assert.equal(container.querySelector(`#relative-question-${calculatorId}`).value, '60.00');
  await act(async () => editorButton('Equal weights').click());
  assert.equal(container.querySelector(`#relative-question-${calculatorId}`).value, '1');
  assert.equal(container.querySelector('output[aria-label="Question 1 percentage"]').textContent, '50%');
  await act(async () => container.querySelector('[role="switch"][aria-label="Relative question weights"]').click());
  assert.equal(container.querySelector(`#weight-${calculatorId}`).value, '50');
});

test('relative mode rejects totals above and below 100 without changing entered percentages', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockRelativeModelEditor();
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector(`#weight-${calculatorId}`));
  const toggle = container.querySelector('[role="switch"][aria-label="Relative question weights"]');
  for (const value of ['63.33', '50']) {
    await changeInput(container.querySelector(`#weight-${calculatorId}`), value);
    await act(async () => toggle.click());
    assert.equal(toggle.getAttribute('aria-checked'), 'false');
    assert.equal(container.querySelector(`#weight-${calculatorId}`).value, value);
    assert.equal(container.querySelector(`#weight-${modelId}`).value, '40.00');
    assert.match(container.textContent, /Weights must total 100% before enabling relative weight/);
    const notice = container.querySelector('#model-editor-notice');
    assert.match(notice.textContent, /Question weights: Weights must total 100%/);
    assert.equal(notice.previousElementSibling.querySelector('[role="tablist"]') !== null, true);
    assert.equal(container.querySelector('[role="tabpanel"] [role="alert"]'), null);
  }
  await changeInput(container.querySelector(`#weight-${calculatorId}`), '60');
  await act(async () => toggle.click());
  assert.equal(toggle.getAttribute('aria-checked'), 'true');
  assert.equal(container.querySelector('output[aria-label="Question 1 percentage"]').textContent, '60%');
  assert.doesNotMatch(container.textContent, /Weights must total 100% before enabling relative weight/);
});

test('option groups have independent references and submit percentage weights', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockRelativeModelEditor();
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector(`#option-percent-${calculatorId}`));
  assert.equal(container.querySelector(`#option-percent-${calculatorId}`).value, '25');
  assert.equal(container.querySelector(`#option-percent-${modelId}`).value, '75');
  await act(async () => container.querySelector(`[aria-label="Relative option weights for question 2"]`).click());
  assert.equal(container.querySelector(`#reference-option-${modelId}`), null);
  const firstReference = container.querySelector('[aria-label="Use option 1 as reference for question 2"]');
  const secondReference = container.querySelector('[aria-label="Use option 2 as reference for question 2"]');
  await changeInput(container.querySelector(`#relative-option-${calculatorId}`), '0');
  assert.equal(firstReference.disabled, true);
  await changeInput(container.querySelector(`#relative-option-${calculatorId}`), '25');
  assert.equal(firstReference.disabled, false);
  await act(async () => secondReference.click());
  assert.equal(secondReference.getAttribute('aria-pressed'), 'true');
  assert.equal(firstReference.getAttribute('aria-pressed'), 'false');
  assert.equal(container.querySelector(`#relative-option-${modelId}`).value, '1');
  assert.equal(container.querySelector(`#relative-option-${calculatorId}`).value, '0.333333');
  assert.equal(container.querySelector('output[aria-label="Option percentage: Fever"]').textContent, '75%');
  assert.equal(container.querySelector(`#weight-${modelId}`).value, '40.00');
  await act(async () => editorButton('Save as draft').click());
  await waitFor(() => !router.state.location.pathname.endsWith('/edit'));
  const body = JSON.parse(managementRequests.find(config => config.method === 'put').data);
  assert.deepEqual(body.questionRules.map(rule => rule.weight), ['60.00', '40.00']);
  assert.deepEqual(body.questionRules[1].optionRules.map(rule => rule.weight), ['25', '75']);
  assert.equal(managementRequests.some(config => config.url.endsWith('/confirm')), false);
});

test('percentage mode validates before Confirm and saves scoring before confirming', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockRelativeModelEditor();
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector(`#weight-${calculatorId}`));
  await changeInput(container.querySelector(`#weight-${calculatorId}`), '110');
  assert.equal(container.querySelector(`#weight-${calculatorId}`).getAttribute('aria-invalid'), 'true');
  await act(async () => editorButton('Confirm').click());
  assert.equal(managementRequests.some(config => config.method !== 'get'), false);
  await changeInput(container.querySelector(`#weight-${calculatorId}`), '60');
  await act(async () => editorButton('Confirm').click());
  await waitFor(() => !router.state.location.pathname.endsWith('/edit'));
  const writes = managementRequests.filter(config => config.method !== 'get');
  assert.ok(writes[0].url.endsWith('/scoring'));
  assert.ok(writes[1].url.endsWith('/confirm'));
  await waitFor(() => container.textContent.includes('Ready'));
});

test('successful saves update Reset baseline even when Confirm fails', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockRelativeModelEditor({ failConfirm: true });
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector(`#weight-${calculatorId}`));
  await changeInput(container.querySelector(`#weight-${calculatorId}`), '70');
  await changeInput(container.querySelector(`#weight-${modelId}`), '30');
  await act(async () => editorButton('Confirm').click());
  await waitFor(() => container.textContent.includes('Confirmation could not be completed.'));
  assert.equal(router.state.location.pathname, modelEditPath());
  await changeInput(container.querySelector(`#weight-${calculatorId}`), '50');
  await act(async () => editorButton('Reset weights').click());
  assert.equal(container.querySelector(`#weight-${calculatorId}`).value, '70');
  assert.equal(container.querySelector(`#weight-${modelId}`).value, '30');
});

test('failed save keeps edited values; Cancel discards through the shared dialog', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockRelativeModelEditor({ failSave: true });
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector(`#weight-${calculatorId}`));
  await changeInput(container.querySelector(`#weight-${calculatorId}`), '55');
  await act(async () => editorButton('Save as draft').click());
  await waitFor(() => container.textContent.includes('Scoring could not be saved.'));
  assert.equal(container.querySelector(`#weight-${calculatorId}`).value, '55');
  await act(async () => editorButton('Cancel').click());
  await waitFor(() => !!document.querySelector('[role="dialog"]'));
  await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find(el => el.textContent === 'Discard changes').click());
  await waitFor(() => !router.state.location.pathname.endsWith('/edit'));
});

test('model editor fixes the first threshold at zero and blocks Ready editing', async () => {
  role = 'CLINICIAN'; auth = authenticated(); mockRelativeModelEditor();
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  await clickTab('Decisions');
  assert.ok(container.querySelector(`#min-score-${versionId}`));
  assert.equal(container.querySelector(`input#min-score-${versionId}`), null);
  assert.equal(container.querySelector(`#min-score-${versionId}`).textContent, '0');
  assert.ok(editorButton('Reset thresholds'));
  assert.equal(container.querySelectorAll('table:not(.sr-only) th').length, 3);
  mockRelativeModelEditor({ initial: modelFixture() });
  client.clear();
  await navigate(modelEditPath().replace(modelId, calculatorId));
  await waitFor(() => pageText() === 'Model v1 is Ready');
  assert.equal(container.querySelector('form'), null);
});

function mockThresholdEditor(thresholds, { failConfirm = false } = {}) {
  const decisions = thresholds.map((_, index) => ({ id: `96122e75-2bc8-4377-a782-df7600a110${String(index).padStart(2, '0')}`, label: `Decision ${index + 1}`, position: index + 1 }));
  let model = { ...modelFixture(), status: 'DRAFT', decisionRules: thresholds.flatMap((value, index) => value === '' ? [] : [{ decisionOptionId: decisions[index].id, minScore: value }]) };
  managementTransport = async config => {
    if (config.url.endsWith('/scoring')) {
      model = { ...model, ...JSON.parse(config.data) };
      return response(config, 200, model);
    }
    if (config.url.endsWith('/confirm')) {
      if (failConfirm) return response(config, 409, { message: 'Confirmation could not be completed.' });
      model = { ...model, status: 'READY' };
      return response(config, 200, model);
    }
    return response(config, 200, config.url.includes('/models/') ? model : config.url.includes('/versions/') ? { ...editorFixture(), status: 'READY', decisionOptions: [...decisions].reverse(), modelVersions: [model] } : detailFixture());
  };
  return decisions;
}
async function openThresholdEditor(thresholds, options) {
  role = 'CLINICIAN'; auth = authenticated();
  const decisions = mockThresholdEditor(thresholds, options);
  await mount(modelEditPath());
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  await clickTab('Decisions');
  return decisions;
}
function thresholdInput(id) { return container.querySelector(`#min-score-${id}`); }
function thresholdThumb(id) { return container.querySelector(`[data-threshold-id="${id}"] input`); }
async function thresholdKey(id, key) {
  await act(async () => {
    const input = thresholdThumb(id);
    input.focus();
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
    input.dispatchEvent(new window.KeyboardEvent('keyup', { key, bubbles: true }));
  });
}

test('decision inputs update exact ranges, preserve invalid raw values and the valid slider, and reset', async () => {
  const decisions = await openThresholdEditor(['0', '35', '70']);
  const last = decisions[2].id;
  assert.deepEqual([...container.querySelectorAll('tbody tr td:first-child')].map(el => el.textContent), ['Decision 1', 'Decision 2', 'Decision 3']);
  assert.match(container.textContent, /\[0, 35\)/);
  await changeInput(thresholdInput(last), '110');
  assert.equal(thresholdInput(last).value, '110');
  assert.equal(thresholdInput(last).getAttribute('aria-invalid'), 'true');
  assert.equal(thresholdThumb(last).value, '70');
  assert.match(container.textContent, /\[70, 100\]/);
  await changeInput(thresholdInput(last), '34.9999');
  assert.match(container.textContent, /Must be at least 35/);
  assert.equal(thresholdThumb(last).value, '70');
  await changeInput(thresholdInput(last), '35');
  assert.match(container.textContent, /Empty range/);
  assert.equal(thresholdThumb(last).value, '35');
  await act(async () => editorButton('Reset thresholds').click());
  assert.equal(thresholdInput(last).value, '70');
  assert.equal(thresholdThumb(last).value, '70');
});

test('four tied decisions expose only movable edges; choosing a marker focuses and moves that ID', async () => {
  const decisions = await openThresholdEditor(['0', '35', '35', '35', '35', '100']);
  const marker = [...container.querySelectorAll('button')].find(el => el.textContent === '35 · 4 decisions');
  await act(async () => marker.click());
  await waitFor(() => !!document.querySelector('[role="dialog"]'));
  const choices = [...document.querySelectorAll('[role="dialog"] li button')];
  assert.deepEqual(choices.map(button => button.disabled), [false, true, true, false]);
  assert.match(choices[0].textContent, /Drag left/);
  assert.match(choices[3].textContent, /Drag right/);
  await act(async () => choices[3].click());
  await waitFor(() => document.activeElement === thresholdThumb(decisions[4].id));
  await thresholdKey(decisions[4].id, 'ArrowRight');
  assert.equal(thresholdInput(decisions[4].id).value, '35.0001');
  assert.equal(thresholdInput(decisions[3].id).value, '35');
  await thresholdKey(decisions[4].id, 'ArrowLeft');
  assert.equal(thresholdInput(decisions[4].id).value, '35');
  await thresholdKey(decisions[4].id, 'ArrowRight');
  assert.equal(thresholdInput(decisions[4].id).value, '35.0001');
  await changeInput(thresholdInput(decisions[1].id), '34.9999');
  assert.equal(thresholdThumb(decisions[1].id).value, '34.9999');
  assert.equal(thresholdInput(decisions[2].id).value, '35');
  assert.match(container.textContent, /35 · 2 decisions/);
});

for (const thresholds of [['0', '0', '0', '0'], ['0', '100', '100', '100']]) {
  test(`endpoint group ${thresholds.join(',')} only enables the movable edge`, async () => {
    const decisions = await openThresholdEditor(thresholds);
    const label = thresholds[1] === '0' ? '0 · 4 decisions' : '100 · 3 decisions';
    await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === label).click());
    await waitFor(() => !!document.querySelector('[role="dialog"]'));
    const choices = [...document.querySelectorAll('[role="dialog"] li button')];
    const movable = thresholds[1] === '0' ? 3 : 0;
    assert.deepEqual(choices.map((el, i) => el.disabled), choices.map((_, i) => i !== movable));
    await act(async () => choices[movable].click());
    const id = decisions[thresholds[1] === '0' ? 3 : 1].id;
    await waitFor(() => document.activeElement === thresholdThumb(id));
    await thresholdKey(id, thresholds[1] === '0' ? 'ArrowRight' : 'ArrowLeft');
    assert.equal(thresholdInput(id).value, thresholds[1] === '0' ? '0.0001' : '99.9999');
    assert.equal(thresholdInput(decisions[0].id).textContent, '0');
  });
}

test('new drafts reset to zero plus unset thresholds, and Confirm accepts tied thresholds in position order', async () => {
  const decisions = await openThresholdEditor(['', '', '']);
  assert.equal(thresholdInput(decisions[0].id).textContent, '0');
  await changeInput(thresholdInput(decisions[1].id), '35');
  await act(async () => editorButton('Reset thresholds').click());
  assert.equal(thresholdInput(decisions[1].id).value, '');
  await changeInput(thresholdInput(decisions[1].id), '0');
  await changeInput(thresholdInput(decisions[2].id), '0');
  await act(async () => editorButton('Confirm').click());
  await waitFor(() => !router.state.location.pathname.endsWith('/edit'));
  const payload = JSON.parse(managementRequests.find(config => config.url.endsWith('/scoring')).data);
  assert.deepEqual(payload.decisionRules, decisions.map(decision => ({ decisionOptionId: decision.id, minScore: '0' })));
});

test('Reset thresholds uses the last successful save when Confirm fails', async () => {
  const decisions = await openThresholdEditor(['0', '35', '70'], { failConfirm: true });
  await changeInput(thresholdInput(decisions[2].id), '80');
  await act(async () => editorButton('Confirm').click());
  await waitFor(() => container.textContent.includes('Confirmation could not be completed.'));
  await changeInput(thresholdInput(decisions[2].id), '90');
  await act(async () => editorButton('Reset thresholds').click());
  assert.equal(thresholdInput(decisions[2].id).value, '80');
});


test('Equal thresholds evenly divides the score range and Reset restores the baseline', async () => {
  const decisions = await openThresholdEditor(['0', '35', '70']);
  await act(async () => editorButton('Equal thresholds').click());
  assert.equal(thresholdInput(decisions[0].id).textContent, '0');
  assert.equal(thresholdInput(decisions[1].id).value, '33.3333');
  assert.equal(thresholdInput(decisions[2].id).value, '66.6667');
  assert.equal(thresholdThumb(decisions[1].id).value, '33.3333');
  await act(async () => editorButton('Reset thresholds').click());
  assert.equal(thresholdInput(decisions[1].id).value, '35');
  assert.equal(thresholdInput(decisions[2].id).value, '70');
});

function mockQuestionnaireModels({ failOnce = false, draftQuestionnaire = false } = {}) {
  const freshId = 'a6122e75-2bc8-4377-a782-df7600a11013';
  const models = [modelFixture(), { ...modelFixture(), id: calculatorId, version: 2, status: 'DRAFT' }, { ...modelFixture(), id: versionId, version: 3, source: 'TRAINING' }];
  let created;
  managementTransport = async config => {
    if (config.method === 'post' && config.url.endsWith('/models')) {
      if (failOnce) { failOnce = false; return response(config, 409, { message: 'Please retry creating the model.' }); }
      const body = JSON.parse(config.data);
      const source = models.find(model => model.id === body.sourceModelVersionId);
      created = { ...modelFixture(), id: freshId, version: 4, status: 'DRAFT', parentModelId: source?.id ?? null, questionRules: source?.questionRules ?? [], decisionRules: source?.decisionRules ?? [] };
      models.push(created);
      return response(config, 201, created);
    }
    if (config.url.includes('/models/')) return response(config, 200, created ?? models.find(model => config.url.endsWith(model.id)));
    return response(config, 200, config.url.includes('/versions/') ? { ...editorFixture(), status: draftQuestionnaire ? 'DRAFT' : 'READY', modelVersions: models } : detailFixture());
  };
  return freshId;
}
async function openModelTable(options) {
  role = 'CLINICIAN'; auth = authenticated();
  const id = mockQuestionnaireModels(options);
  await mount(`/calculators-management/${calculatorId}/versions/${versionId}`);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  await clickTab('Models');
  return id;
}
async function openModelActions(version) {
  await act(async () => container.querySelector(`[aria-label="Actions for model v${version}"]`).click());
  await waitFor(() => !!document.querySelector('[role="menuitem"]'));
  return [...document.querySelectorAll('[role="menuitem"]')];
}

test('New model creates an empty draft exactly once and navigates to its scoring editor', async () => {
  const freshId = await openModelTable();
  const button = editorButton('New model');
  await act(async () => { button.click(); button.click(); });
  await waitFor(() => router.state.location.pathname.endsWith(`/models/${freshId}/edit`));
  await waitFor(() => !!container.querySelector(`#weight-${calculatorId}`));
  const requests = managementRequests.filter(config => config.method === 'post');
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].data), {});
  assert.equal(container.querySelector(`#weight-${calculatorId}`).value, '');
});

for (const version of [1, 3]) {
  test(`Ready model v${version} has a placeholder Train and duplicates into an editable draft`, async () => {
    const freshId = await openModelTable();
    let items = await openModelActions(version);
    assert.deepEqual(items.map(item => item.textContent), ['Train', 'Duplicate model']);
    assert.equal(document.querySelectorAll('[role="menuitem"] svg').length, 0);
    await act(async () => items[0].click());
    assert.equal(managementRequests.some(config => config.method === 'post'), false);
    items = await openModelActions(version);
    await act(async () => items[1].click());
    await waitFor(() => router.state.location.pathname.endsWith(`/models/${freshId}/edit`));
    await waitFor(() => !!container.querySelector(`#weight-${calculatorId}`));
    assert.deepEqual(JSON.parse(managementRequests.find(config => config.method === 'post').data), { sourceModelVersionId: version === 1 ? modelId : versionId });
    assert.equal(container.querySelector(`#weight-${calculatorId}`).value, '60.00');
  });
}

test('Draft models expose Edit only in their action menu', async () => {
  await openModelTable();
  assert.equal(container.querySelector('[aria-label="Edit model v2"]'), null);
  assert.equal(container.querySelector('[aria-label="Edit model v1"]'), null);
  const items = await openModelActions(2);
  assert.deepEqual(items.map(item => item.textContent), ['Edit']);
  await act(async () => items[0].click());
  await waitFor(() => router.state.location.pathname === modelEditPath().replace(modelId, calculatorId));
  assert.equal(managementRequests.some(config => config.method === 'post'), false);
});

test('model creation failures keep the table usable for retry; draft questionnaires cannot create models', async () => {
  const freshId = await openModelTable({ failOnce: true });
  await act(async () => editorButton('New model').click());
  await waitFor(() => document.body.textContent.includes('Model could not be created.'));
  assert.ok(router.state.location.pathname.endsWith(`/versions/${versionId}`));
  await waitFor(() => !editorButton('New model').disabled);
  await act(async () => editorButton('New model').click());
  await waitFor(() => router.state.location.pathname.endsWith(`/models/${freshId}/edit`));
  mockQuestionnaireModels({ draftQuestionnaire: true }); client.clear();
  await navigate(`/calculators-management/${calculatorId}/versions/${versionId}`);
  await waitFor(() => !!container.querySelector('[role="tab"]'));
  await clickTab('Models');
  assert.equal(editorButton('New model').disabled, true);
});

function workflowFixture() {
  return {
    calculatorId, calculatorName: 'Synthetic dynamic calculator', calculatorVersionId: versionId, modelVersionId: modelId,
    questions: [
      { id: modelId, prompt: 'Which features are present?', type: 'MULTI_SELECT', position: 30, options: [{ id: modelId, label: 'Second multi option', position: 20 }, { id: versionId, label: 'First multi option', position: 10 }] },
      { id: calculatorId, prompt: 'Has the patient had a fever?', type: 'YES_NO', position: 10, options: [] },
      { id: versionId, prompt: 'Choose one feature', type: 'SINGLE_SELECT', position: 20, options: [{ id: modelId, label: 'Second single option', position: 20 }, { id: calculatorId, label: 'First single option', position: 10 }] },
    ],
  };
}
async function openWorkflow(state = 'anonymous', form = workflowFixture()) {
  role = state === 'anonymous' ? 'PUBLIC' : state;
  if (state !== 'anonymous') auth = authenticated();
  await mount('/calculators');
  await waitFor(() => pageText() === 'Clinical Decision Support');
  await act(async () => {
    const subject = state === 'anonymous' ? 'anonymous' : 'verified-sub';
    const workflowId = useAssessmentWorkflow.getState().start({ subject, calculatorId, calculatorVersionId: versionId, modelVersionId: modelId, version: 3 });
    client.setQueryData(assessmentKeys.workflowForm(subject, calculatorId, workflowId), form);
    await router.navigate(`/calculators/${calculatorId}/versions/${versionId}/questions/10`);
  });
  await waitFor(() => pageText() === form.questions.find(q => q.position === 10).prompt);
}
function workflowButton(label) { return [...container.querySelectorAll('button')].find(button => button.textContent.trim() === label); }
async function workflowClick(label) { await act(async () => { workflowButton(label).click(); }); }
async function chooseOption(label) {
  await act(async () => { [...container.querySelectorAll('label')].find(row => row.textContent.trim() === label).click(); });
}
for (const state of ['anonymous', 'PUBLIC', 'CLINICIAN']) {
  test(`${state} has the same focused workflow and restores false, single and multi answers through URL history`, async () => {
    await openWorkflow(state);
    assert.equal(container.querySelector('[data-layout]').dataset.layout, 'focused');
    assert.equal(container.querySelector('nav'), null);
    assert.equal(container.querySelector('[aria-label="Account menu"]'), null);
    assert.equal(workflowButton('Previous').disabled, true);
    assert.match(container.textContent, /Synthetic dynamic calculator v3/);
    assert.match(container.textContent, /1 of 3/);
    await chooseOption('No');
    assert.equal(useAssessmentWorkflow.getState().active.answers[calculatorId], false);
    await workflowClick('Next');
    await waitFor(() => router.state.location.pathname.endsWith('/questions/20'));
    assert.deepEqual([...container.querySelectorAll('label')].map(row => row.textContent), ['First single option', 'Second single option']);
    await chooseOption('Second single option');
    await workflowClick('Next');
    await waitFor(() => router.state.location.pathname.endsWith('/questions/30'));
    await chooseOption('First multi option');
    await chooseOption('Second multi option');
    assert.deepEqual(useAssessmentWorkflow.getState().active.answers[modelId], [versionId, modelId]);
    await navigate(-1);
    await waitFor(() => router.state.location.pathname.endsWith('/questions/20'));
    assert.equal(container.querySelector('[role="radio"][data-checked]')?.textContent ?? '', '');
    assert.ok([...container.querySelectorAll('label')].find(row => row.textContent === 'Second single option').querySelector('[data-checked]'));
    await navigate(-1);
    await waitFor(() => router.state.location.pathname.endsWith('/questions/10'));
    assert.ok([...container.querySelectorAll('label')].find(row => row.textContent === 'No').querySelector('[data-checked]'));
    await navigate(1); await navigate(1);
    await waitFor(() => router.state.location.pathname.endsWith('/questions/30'));
    assert.equal(container.querySelectorAll('[role="checkbox"][data-checked]').length, 2);
    assert.ok(workflowButton('Submit'));
    assert.equal(questionnaireRequests.length, 0);
  });
}
test('Submit sends actual IDs once, retains anonymous result in memory, and clears workflow', async () => {
  await openWorkflow();
  await chooseOption('No');
  await workflowClick('Next');
  await chooseOption('First single option');
  await workflowClick('Next');
  await chooseOption('First multi option');
  await chooseOption('First multi option');
  let finish;
  questionnaireTransport = config => new Promise(resolve => { finish = () => resolve(response(config, 201, { id: calculatorId, calculatorId, calculatorVersionId: versionId, modelVersionId: modelId, score: '0', decision: { id: versionId, label: 'Synthetic low' }, createdAt: audit.createdAt })); });
  const button = workflowButton('Submit');
  assert.equal(button.querySelector('svg'), null);
  await act(async () => { button.click(); button.click(); });
  await waitFor(() => !!finish);
  assert.equal(questionnaireRequests.length, 1);
  assert.equal(workflowButton('Submitting...').disabled, true);
  assert.equal(workflowButton('Previous').disabled, true);
  assert.deepEqual(JSON.parse(questionnaireRequests[0].data), { modelVersionId: modelId, answers: [{ questionId: calculatorId, value: false }, { questionId: versionId, value: calculatorId }, { questionId: modelId, value: [] }] });
  await act(async () => { finish(); });
  await waitFor(() => router.state.location.pathname === `/results/${calculatorId}`);
  assert.equal(useAssessmentWorkflow.getState().active, null);
  assert.equal(client.getQueryData(assessmentKeys.result('anonymous', calculatorId)).score, '0');
  assert.equal(requests.length, 0);
});
test('failed submission preserves answers and model; retry never switches to a newer publication', async () => {
  await openWorkflow(); await chooseOption('Yes'); await workflowClick('Next'); await workflowClick('Next');
  let fail = true;
  questionnaireTransport = async config => fail ? response(config, 503, { message: 'Internal private stack trace' }) : response(config, 201, { id: calculatorId, calculatorId, calculatorVersionId: versionId, modelVersionId: modelId, score: '25', decision: { id: versionId, label: 'Synthetic low' }, createdAt: audit.createdAt });
  await workflowClick('Submit');
  await waitFor(() => !!container.querySelector('[role="alert"]'));
  assert.equal(container.textContent.includes('Internal private stack trace'), false);
  assert.equal(useAssessmentWorkflow.getState().active.answers[calculatorId], true);
  assert.equal(useAssessmentWorkflow.getState().active.modelVersionId, modelId);
  fail = false;
  await workflowClick('Submit');
  await waitFor(() => router.state.location.pathname.startsWith('/results/'));
  assert.equal(questionnaireRequests.length, 2);
});
test('publication conflict retains answers, disables Submit and offers an explicit restart', async () => {
  await openWorkflow(); await chooseOption('Yes'); await workflowClick('Next'); await workflowClick('Next');
  questionnaireTransport = async config => response(config, 409, { code: 'MODEL_VERSION_CHANGED', message: 'Private details' });
  await workflowClick('Submit');
  await waitFor(() => container.textContent.includes('The published calculator has changed'));
  assert.equal(useAssessmentWorkflow.getState().active.answers[calculatorId], true);
  assert.equal(workflowButton('Submit').disabled, true);
  assert.equal(questionnaireRequests.length, 1);
});
test('Exit cancel preserves answers; confirmed exit clears them and navigation away is blocked', async () => {
  await openWorkflow(); await chooseOption('No');
  await workflowClick('Exit');
  await waitFor(() => !!document.querySelector('[role="alertdialog"]'));
  const dialogButton = label => [...document.querySelectorAll('[role="alertdialog"] button')].find(b => b.textContent === label);
  await act(async () => dialogButton('Continue').click());
  await waitFor(() => !document.querySelector('[role="alertdialog"]'));
  assert.equal(useAssessmentWorkflow.getState().active.answers[calculatorId], false);
  assert.ok(router.state.location.pathname.endsWith('/questions/10'));
  await navigate('/calculators');
  await waitFor(() => !!document.querySelector('[role="alertdialog"]'));
  await act(async () => dialogButton('Exit').click());
  await waitFor(() => router.state.location.pathname === '/calculators');
  assert.equal(useAssessmentWorkflow.getState().active, null);
});
test('invalid positions and mismatched versions never read a different form', async () => {
  await openWorkflow();
  for (const suffix of ['0','-1','1.5','999','9007199254740992']) {
    await navigate(`/calculators/${calculatorId}/versions/${versionId}/questions/${suffix}`);
    await waitFor(() => pageText() === 'Questionnaire unavailable');
  }
  await navigate(`/calculators/${calculatorId}/versions/${modelId}/questions/10`);
  await waitFor(() => container.textContent.includes('does not belong'));
  assert.equal(questionnaireRequests.length, 0);
});
test('NUMBER is explicitly unsupported and cannot be submitted; untouched Exit needs no dialog', async () => {
  const form = workflowFixture(); form.questions.find(q => q.position === 10).type = 'NUMBER';
  await openWorkflow('anonymous', form);
  assert.match(container.textContent, /Numeric scoring is not supported/);
  assert.equal(workflowButton('Next').disabled, true);
  assert.equal(questionnaireRequests.length, 0);
  await workflowClick('Exit');
  await waitFor(() => router.state.location.pathname === '/calculators');
  assert.equal(useAssessmentWorkflow.getState().active, null);
  assert.equal(document.querySelector('[role="alertdialog"]'), null);
});

async function selectPublishedCalculator() {
  publicTransport = async config => response(config, 200, [calculator]);
  await mount('/calculators');
  await waitFor(() => !!container.querySelector('[role="combobox"]') && !container.querySelector('[role="combobox"]').disabled);
  await act(async () => container.querySelector('[role="combobox"]').click());
  await waitFor(() => !!document.querySelector('[role="option"]'));
  await act(async () => document.querySelector('[role="option"]').click());
  await waitFor(() => !container.querySelector('button[type="submit"]').disabled);
}
test('Start retrieval errors retain selection and retry without creating an incomplete workflow', async () => {
  await selectPublishedCalculator();
  const original = questionnaireTransport;
  questionnaireTransport = async config => response(config, 503, { message: 'Private retrieval failure' });
  await act(async () => container.querySelector('button[type="submit"]').click());
  await waitFor(() => container.textContent.includes('Unable to load the questionnaire'));
  assert.equal(useAssessmentWorkflow.getState().active, null);
  assert.equal(container.textContent.includes('Private retrieval failure'), false);
  assert.match(container.querySelector('[role="combobox"]').textContent, /IBCS v3/);
  questionnaireTransport = original;
  await act(async () => container.querySelector('button[type="submit"]').click());
  await waitFor(() => pageText() === 'Synthetic question?');
  assert.equal(questionnaireRequests.length, 2);
});
test('empty forms and publication mismatches at Start never silently initialize an assessment', async () => {
  await selectPublishedCalculator();
  questionnaireTransport = async config => response(config, 200, { calculatorId: calculator.id, calculatorName: 'IBCS', calculatorVersionId: calculator.calculatorVersionId, modelVersionId: calculator.modelVersionId, questions: [] });
  await act(async () => container.querySelector('button[type="submit"]').click());
  await waitFor(() => container.textContent.includes('has no questions'));
  assert.equal(useAssessmentWorkflow.getState().active, null);
  questionnaireTransport = async config => response(config, 200, { calculatorId: calculator.id, calculatorName: 'IBCS', calculatorVersionId: calculator.calculatorVersionId, modelVersionId: modelId, questions: workflowFixture().questions });
  await act(async () => container.querySelector('button[type="submit"]').click());
  await waitFor(() => container.textContent.includes('published calculator has changed'));
  assert.equal(useAssessmentWorkflow.getState().active, null);
  assert.equal(router.state.location.pathname, '/calculators');
});
test('leaving selection while Start is loading cancels the read and does not navigate later', async () => {
  await selectPublishedCalculator();
  let finish;
  questionnaireTransport = config => new Promise(resolve => { finish = () => resolve(response(config, 200, { calculatorId: calculator.id, calculatorName: 'IBCS', calculatorVersionId: calculator.calculatorVersionId, modelVersionId: calculator.modelVersionId, questions: workflowFixture().questions })); });
  await act(async () => container.querySelector('button[type="submit"]').click());
  await waitFor(() => !!finish);
  const signal = questionnaireRequests[0].signal;
  await navigate('/results/previous');
  assert.equal(signal.aborted, true);
  await act(async () => finish());
  assert.equal(router.state.location.pathname, '/results/previous');
  assert.equal(useAssessmentWorkflow.getState().active, null);
});

function resultReceipt() {
  return { id:calculatorId,calculatorId,calculatorVersionId:versionId,modelVersionId:modelId,score:'68.5432',decision:{id:versionId,label:'Calculated original decision'},createdAt:audit.createdAt,context:{calculatorName:'Original calculator',questionnaireVersion:3,answeredQuestions:2,totalQuestions:6} };
}
function resultDetail() {
  return { user:null,id:calculatorId,modelVersionId:modelId,score:'68.5',createdAt:audit.createdAt,decisionOption:{id:versionId,label:'Calculated original decision'},hasFeedback:true,
    answers:[{questionId:calculatorId,value:false}], modelVersion:{id:modelId,version:7,calculatorVersion:{id:versionId,version:3,calculator:{id:calculatorId,name:'Original calculator'},questions:workflowFixture().questions,decisionOptions:[{id:versionId,label:'Calculated original decision',position:20},{id:modelId,label:'Independent decision',position:10}]}},
    feedbackSummary:[{decisionOptionId:modelId,count:99}],myFeedback:null };
}
async function openResult(state='anonymous', {receipt=true,detail=resultDetail()}={}) {
  role=state==='anonymous'?'PUBLIC':state;
  if(state!=='anonymous')auth=authenticated();
  resultTransport=async config=>response(config,200,detail);
  await mount('/calculators');await waitFor(()=>pageText()==='Clinical Decision Support');
  await act(async()=>{if(receipt)client.setQueryData(assessmentKeys.result(state==='anonymous'?'anonymous':'verified-sub',calculatorId),resultReceipt());await router.navigate(`/results/${calculatorId}`);});
  await waitFor(()=>container.textContent.includes('Calculated original decision'));
}
function feedbackSection(){return container.querySelector('[aria-labelledby="clinical-feedback-heading"]');}
function feedbackButton(label){return [...feedbackSection().querySelectorAll('button')].find(b=>b.textContent.trim()===label);}
test('anonymous result uses the saved submit response with metadata and preserves sign-in destination',async()=>{
 let options;auth.signinRedirect=async value=>{options=value;};
 await openResult();
 assert.equal(container.querySelector('[data-layout]').dataset.layout,'public');
 assert.match(container.textContent,/Original calculator v3/);assert.match(container.textContent,/68.5%/);assert.match(container.textContent,/2 of 6/);
 assert.equal(resultRequests.length,0);assert.equal(questionnaireRequests.length,0);
 assert.equal(feedbackSection().querySelector('[role="radiogroup"]'),null);
 await act(async()=>feedbackButton('Sign in').click());
 assert.deepEqual(options,{state:{returnTo:`/results/${calculatorId}`}});
 assert.equal(resultRequests.length,0);
});
test('PUBLIC result has no feedback request and account switching uses interactive reauthentication',async()=>{
 let options;auth=authenticated();auth.signinRedirect=async value=>{options=value;};
 await openResult('PUBLIC');
 assert.equal(feedbackSection().querySelector('[role="radiogroup"]'),null);
 assert.equal(resultRequests.length,0);
 await act(async()=>feedbackButton('Sign in with another account').click());
 assert.deepEqual(options,{state:{returnTo:`/results/${calculatorId}`},prompt:'login select_account'});
 assert.equal(silentCalls,0);
});
test('clinician refresh retrieves persisted result and own feedback using original version options',async()=>{
 await openResult('CLINICIAN',{receipt:false});
 await waitFor(()=>!!feedbackSection().querySelector('[role="radiogroup"]'));
 assert.equal(container.querySelector('[data-layout]').dataset.layout,'clinician');
 assert.match(container.textContent,/Model versionv7/);
 assert.deepEqual([...feedbackSection().querySelectorAll('label')].map(row=>row.textContent),['Independent decision','Calculated original decision']);
 assert.equal(feedbackSection().querySelectorAll('[role="radio"][data-checked]').length,0);
 assert.equal(feedbackButton('Submit feedback').disabled,true);
 assert.equal(container.textContent.includes('99'),false);
 assert.equal(resultRequests.filter(r=>r.method==='get').length,1);
 assert.equal(resultRequests.some(r=>r.method==='post'),false);
});
test('feedback stays editable after create and update, with saved selection and no edit gate',async()=>{
 const detail=resultDetail();await openResult('CLINICIAN',{detail});await waitFor(()=>!!feedbackSection().querySelector('[role="radiogroup"]'));
 let finish;resultTransport=config=>config.method==='put'?new Promise(resolve=>{finish=()=>{detail.myFeedback={id:modelId,assessmentId:calculatorId,reviewerId:calculatorId,decisionOptionId:JSON.parse(config.data).decisionOptionId,createdAt:audit.createdAt,updatedAt:audit.updatedAt};resolve(response(config,200,detail.myFeedback));};}):Promise.resolve(response(config,200,detail));
 await act(async()=>[...feedbackSection().querySelectorAll('label')].find(row=>row.textContent==='Independent decision').click());const submit=feedbackButton('Submit feedback');await act(async()=>{submit.click();submit.click();});await waitFor(()=>!!finish&&!!feedbackButton('Saving...'));
 assert.equal(resultRequests.filter(r=>r.method==='put').length,1);await act(async()=>finish());await waitFor(()=>!!feedbackButton('Save changes')&&feedbackButton('Save changes').disabled);
 assert.ok([...feedbackSection().querySelectorAll('label')].find(row=>row.textContent==='Independent decision').querySelector('[data-checked]'));assert.equal(feedbackButton('Edit feedback'),undefined);assert.equal(feedbackButton('Cancel'),undefined);assert.equal(feedbackSection().textContent.includes('Feedback submitted'),false);
 await act(async()=>[...feedbackSection().querySelectorAll('label')].find(row=>row.textContent==='Calculated original decision').click());assert.equal(feedbackButton('Save changes').disabled,false);await act(async()=>feedbackButton('Save changes').click());await waitFor(()=>resultRequests.filter(r=>r.method==='put').length===2);await act(async()=>finish());await waitFor(()=>!!feedbackButton('Save changes')&&feedbackButton('Save changes').disabled);
 assert.ok([...feedbackSection().querySelectorAll('label')].find(row=>row.textContent==='Calculated original decision').querySelector('[data-checked]'));assert.equal(resultRequests.some(r=>r.method==='delete'),false);
});
test('feedback retrieval errors keep result visible and retry does not assume missing own feedback',async()=>{
 await openResult('CLINICIAN');await waitFor(()=>!!feedbackSection().querySelector('[role="radiogroup"]'));
 resultTransport=async config=>response(config,503,{message:'Internal private feedback error'});
 await act(async()=>client.invalidateQueries({queryKey:assessmentKeys.detail('verified-sub',calculatorId)}));
 await waitFor(()=>feedbackSection().textContent.includes('could not be loaded'));
 assert.match(container.textContent,/68.5%/);assert.equal(feedbackSection().querySelector('[role="radiogroup"]'),null);
 assert.equal(container.textContent.includes('Internal private feedback error'),false);
 const detail=resultDetail();detail.myFeedback={id:modelId,assessmentId:calculatorId,reviewerId:'b47cb33a-d888-4aa0-a34a-f452ef990e48',decisionOptionId:modelId,createdAt:audit.createdAt,updatedAt:audit.updatedAt};
 resultTransport=async config=>response(config,200,detail);
 await act(async()=>feedbackButton('Retry feedback').click());await waitFor(()=>!!feedbackButton('Save changes') && feedbackButton('Save changes').disabled);
});
test('failed feedback preserves the selection and switching accounts never exposes the previous feedback',async()=>{
 const detail=resultDetail();await openResult('CLINICIAN',{detail});await waitFor(()=>!!feedbackSection().querySelector('[role="radiogroup"]'));
 resultTransport=async config=>config.method==='put'?response(config,503,{message:'Internal failure'}):response(config,200,detail);
 await act(async()=>[...feedbackSection().querySelectorAll('label')].find(row=>row.textContent==='Independent decision').click());
 await act(async()=>feedbackButton('Submit feedback').click());await waitFor(()=>feedbackSection().textContent.includes('could not be saved'));
 assert.ok([...feedbackSection().querySelectorAll('label')].find(row=>row.textContent==='Independent decision').querySelector('[data-checked]'));
 role='PUBLIC';auth={...auth,user:{access_token:'other-token',profile:{sub:'other-sub'}}};
 await act(async()=>root.render(tree()));await waitFor(()=>pageText()==='Result unavailable');
 assert.equal(container.textContent.includes('Independent decision'),false);assert.equal(container.querySelector('[role="radiogroup"]'),null);
});
for(const status of [401,403,404,503])test(`result retrieval ${status} is safe without preview or resubmission`,async()=>{
 role='CLINICIAN';auth=authenticated();resultTransport=async config=>response(config,status,{message:'Private internals'});
 await mount(`/results/${calculatorId}`);await waitFor(()=>pageText()==='Result unavailable');
 assert.equal(container.textContent.includes('Private internals'),false);assert.equal(questionnaireRequests.length,0);assert.equal(resultRequests.filter(r=>r.method!=='get').length,0);
});
test('missing guest receipt and arbitrary assessment IDs do not trigger protected retrieval',async()=>{
 await mount(`/results/${calculatorId}`);await waitFor(()=>pageText()==='Result unavailable');assert.equal(resultRequests.length,0);assert.match(container.textContent,/Public result retrieval after a refresh is not supported/);
 await navigate('/results/invalid');assert.match(container.textContent,/URL is invalid/);assert.equal(resultRequests.length,0);
});
test('Start new assessment resets transient workflow without deleting saved assessment or feedback',async()=>{
 await openResult();useAssessmentWorkflow.getState().start({subject:'anonymous',calculatorId,calculatorVersionId:versionId,modelVersionId:modelId,version:3});
 await act(async()=>[...container.querySelectorAll('button')].find(b=>b.textContent==='Start new assessment').click());await waitFor(()=>router.state.location.pathname==='/calculators');
 assert.equal(useAssessmentWorkflow.getState().active,null);assert.ok(client.getQueryData(assessmentKeys.result('anonymous',calculatorId)));assert.equal(resultRequests.length,0);
});

function historyItem(id=calculatorId, hasFeedback=false) {
 return {user:null,id,createdAt:audit.createdAt,score:'68.5432',decisionOption:{id:versionId,label:'Original decision'},hasFeedback,feedbackCount:hasFeedback?3:0,modelVersion:{id:modelId,version:7,calculatorVersion:{id:versionId,version:3,calculator:{id:calculatorId,name:'Original calculator'}}}};
}
async function openHistory(path='/assessments') { role='CLINICIAN';auth=authenticated();await mount(path);await waitFor(()=>historyRequests.length>0 && !container.querySelector('table[aria-busy="true"]')); }
function historyButton(label) { return [...container.querySelectorAll('button')].find(b=>b.textContent.trim()===label); }
async function openHistoryFilters() { await act(async()=>[...container.querySelectorAll('button')].find(b=>/^Filters/.test(b.textContent)).click());await waitFor(()=>!!document.querySelector('#assessment-filter-feedback')); }
function filterButton(label){return [...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);}

function statisticsSection() { return container.querySelector('section[aria-label="Assessment statistics"]'); }
function weekButton(label) { return statisticsSection().querySelector(`button[aria-label="${label}"]`); }
async function openStatistics(path='/statistics-test') { role='CLINICIAN';auth=authenticated();await mount(path);await waitFor(()=>!!statisticsSection()?.querySelector('table')); }
test('statistics global week sends UTC Monday-Sunday and renders three metrics with seven daily totals',async()=>{
 const start=mondayOfWeek();statsTransport=async config=>response(config,200,{totalSubmitted:13,totalWithFeedback:5,days:[{date:start,submitted:13,withFeedback:5}]});
 await openStatistics();assert.deepEqual(JSON.parse(JSON.stringify(statsRequests[0].params)),{from:start,to:shiftDate(start,6)});
 assert.deepEqual([...statisticsSection().querySelectorAll('dl dd')].map(el=>el.textContent),['13','5','38.5%']);
 assert.equal(statisticsSection().querySelectorAll('table tbody tr').length,7);
 assert.deepEqual([...statisticsSection().querySelector('table tbody tr').querySelectorAll('td')].map(el=>el.textContent),['13','5','8']);
 assert.equal(weekButton('Next week').disabled,true);assert.equal(statisticsSection().querySelectorAll('select,input').length,0);
 assert.equal(statisticsSection().querySelectorAll('.recharts-bar').length,2);assert.match(statisticsSection().textContent,/This week/);
});
test('statistics weeks cache independently, reset on scope change and reject late old-week responses',async()=>{
 await openStatistics('/statistics-test/'+calculatorId);const start=mondayOfWeek();
 await act(async()=>weekButton('Previous week').click());await waitFor(()=>!!statisticsSection().querySelector('table')&&statsRequests.at(-1).params.from===shiftDate(start,-7));
 assert.match(statisticsSection().textContent,/Last week/);assert.equal(weekButton('Next week').disabled,false);
 const count=statsRequests.length;await act(async()=>weekButton('Next week').click());await waitFor(()=>statisticsSection().textContent.includes('This week'));assert.equal(statsRequests.length,count);
 await act(async()=>weekButton('Previous week').click());await waitFor(()=>statisticsSection().textContent.includes('Last week'));assert.equal(statsRequests.length,count);
 let finish;statsTransport=config=>new Promise(resolve=>{finish=()=>resolve(response(config,200,{totalSubmitted:99,totalWithFeedback:0,days:[{date:config.params.from,submitted:99,withFeedback:0}]}));});
 await act(async()=>weekButton('Previous week').click());await waitFor(()=>!!finish);const pending=statsRequests.at(-1);
 assert.match(statisticsSection().textContent,/Loading assessment statistics/);
 statsTransport=async config=>response(config,200,{totalSubmitted:0,totalWithFeedback:0,days:[]});
 await navigate('/statistics-test/'+modelId);await waitFor(()=>statsRequests.at(-1).params.calculatorId===modelId&&!!statisticsSection().querySelector('table'));
 assert.equal(statsRequests.at(-1).params.from,start);assert.match(statisticsSection().textContent,/This week/);assert.equal(pending.signal.aborted,true);
 await act(async()=>finish());assert.deepEqual([...statisticsSection().querySelectorAll('dl dd')].map(el=>el.textContent),['0','0','—']);
});
test('statistics loading, request and invalid-count errors recover without masquerading as a zero week',async()=>{
 let finish;statsTransport=config=>new Promise((resolve,reject)=>{finish=()=>{try{resolve(response(config,503,{message:'Private database details'}));}catch(error){reject(error);}};});
 role='CLINICIAN';auth=authenticated();await mount('/statistics-test');await waitFor(()=>!!finish);
 assert.ok(statisticsSection().querySelector('[data-slot="skeleton"]'));assert.equal(statisticsSection().querySelector('table'),null);
 await act(async()=>finish());await waitFor(()=>!!statisticsSection().querySelector('[role="alert"]'));assert.equal(container.textContent.includes('Private database details'),false);
 assert.deepEqual([...statisticsSection().querySelectorAll('dl dd')].map(el=>el.textContent),['—','—','—']);assert.equal(weekButton('Previous week').disabled,false);
 statsTransport=async config=>response(config,200,{totalSubmitted:1,totalWithFeedback:2,days:[{date:config.params.from,submitted:1,withFeedback:2}]});
 await act(async()=>historyButton('Retry').click());await waitFor(()=>statsRequests.length===2&&statisticsSection().getAttribute('aria-busy')==='false');assert.ok(statisticsSection().querySelector('[role="alert"]'));
 statsTransport=async config=>response(config,200,{totalSubmitted:0,totalWithFeedback:0,days:[]});
 await act(async()=>historyButton('Retry').click());await waitFor(()=>!!statisticsSection().querySelector('table'));
 assert.deepEqual([...statisticsSection().querySelectorAll('dl dd')].map(el=>el.textContent),['0','0','—']);assert.equal(statisticsSection().querySelectorAll('table tbody tr').length,7);
});
test('statistics integration scopes one query per detail and no queries for list rows',async()=>{
 role='CLINICIAN';auth=authenticated();
 managementTransport=async config=>{
   if(config.url.endsWith('/models/'+modelId))return response(config,200,modelFixture());
   if(config.url.endsWith('/versions/'+versionId))return response(config,200,{...editorFixture(),status:'READY'});
   if(config.url==='/calculators')return response(config,200,{items:[],total:0,page:1,pageSize:10,totalPages:0,counts:{all:0,published:0,unpublished:0}});
   return response(config,200,detailFixture());
 };
 await mount('/calculators-management');await waitFor(()=>pageText()==='Calculators management');assert.equal(statsRequests.length,0);
 await navigate('/calculators-management/'+calculatorId);await waitFor(()=>pageText()==='Clinical score');assert.equal(statsRequests.length,0);assert.equal(statisticsSection(),null);await clickTab('Statistics');await waitFor(()=>statsRequests.length===1);assert.equal(statsRequests[0].params.calculatorId,calculatorId);
 await navigate('/calculators-management/'+calculatorId+'/versions/'+versionId);await waitFor(()=>pageText().startsWith('Questionnaire v'));assert.equal(statsRequests.length,1);assert.equal(statisticsSection(),null);await clickTab('Statistics');await waitFor(()=>statsRequests.length===2);assert.equal(statsRequests[1].params.calculatorVersionId,versionId);assert.equal(statsRequests[1].params.calculatorId,calculatorId);
 await navigate('/calculators-management/'+calculatorId+'/versions/'+versionId+'/models/'+modelId);await waitFor(()=>pageText().startsWith('Model v'));assert.equal(statsRequests.length,2);assert.equal(statisticsSection(),null);await clickTab('Statistics');await waitFor(()=>statsRequests.length===3);assert.equal(statsRequests[2].params.modelVersionId,modelId);
 await navigate('/assessments');await waitFor(()=>pageText()==='Assessment history');assert.equal(statsRequests.length,3);
});
for(const state of ['anonymous','PUBLIC'])test(state+' cannot query clinician-only statistics',async()=>{
 role=state==='anonymous'?'PUBLIC':state;if(state==='PUBLIC')auth=authenticated();await mount('/statistics-test');await act(async()=>{});assert.equal(statsRequests.length,0);
});

function statisticsManagement(config) {
 if(config.url.endsWith('/models/'+modelId))return response(config,200,modelFixture());
 if(config.url.endsWith('/versions/'+versionId))return response(config,200,{...editorFixture(),status:'READY',modelVersions:[modelFixture(),{...modelFixture(),id:calculatorId,version:9,status:'DRAFT'}]});
 return response(config,200,{...detailFixture(),versions:[versionFixture(),{...versionFixture(),id:modelId,version:9,status:'DRAFT'}]});
}
test('calculator statistics history locks scope/week, permits Ready questionnaire/model filters and paginates independently',async()=>{
 role='CLINICIAN';auth=authenticated();managementTransport=async config=>statisticsManagement(config);
 historyTransport=async config=>response(config,200,{items:[historyItem()],total:31,page:config.params.page,pageSize:config.params.pageSize,totalPages:Math.ceil(31/config.params.pageSize)});
 await mount('/calculators-management/'+calculatorId);await waitFor(()=>pageText()==='Clinical score');await clickTab('Statistics');await waitFor(()=>historyRequests.length===1);
 const start=mondayOfWeek();assert.deepEqual(JSON.parse(JSON.stringify(historyRequests[0].params)),{calculatorId,from:start,to:shiftDate(start,6),page:1,pageSize:10,sortBy:'createdAt',sortDirection:'desc'});
 await openHistoryFilters();assert.equal(document.querySelector('#assessment-filter-calculator'),null);assert.equal(document.querySelector('#assessment-filter-from'),null);assert.equal(document.querySelector('#assessment-filter-to'),null);
 assert.ok(document.querySelector('#assessment-filter-questionnaire'));assert.ok(document.querySelector('#assessment-filter-model'));
 await selectOption('assessment-filter-questionnaire','v1');await waitFor(()=>!document.querySelector('#assessment-filter-model').disabled);await selectOption('assessment-filter-model','v1');
 await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.modelVersionId===modelId);
 assert.equal(historyRequests.at(-1).params.calculatorVersionId,versionId);assert.equal(statsRequests.length,1,'table filters do not change chart scope');await waitFor(()=>!container.querySelector('[aria-label="Next page"]').disabled);
 await act(async()=>container.querySelector('[aria-label="Next page"]').click());await waitFor(()=>historyRequests.at(-1).params.page===2);
 await act(async()=>weekButton('Previous week').click());await waitFor(()=>historyRequests.at(-1).params.from===shiftDate(start,-7));assert.equal(historyRequests.at(-1).params.page,1);assert.equal(historyRequests.at(-1).params.modelVersionId,modelId);
 await act(async()=>historyButton('Clear filters').click());await waitFor(()=>historyRequests.at(-1).params.modelVersionId===undefined);
 assert.equal(historyRequests.at(-1).params.calculatorId,calculatorId);assert.equal(historyRequests.at(-1).params.from,shiftDate(start,-7));assert.equal(historyRequests.at(-1).params.to,shiftDate(start,-1));
 assert.equal(managementRequests.some(r=>r.url==='/calculators'),false,'locked calculator never fetches global options');
});
test('questionnaire statistics history exposes only scoped models and reset cannot remove fixed context',async()=>{
 role='CLINICIAN';auth=authenticated();managementTransport=async config=>statisticsManagement(config);
 await mount('/calculators-management/'+calculatorId+'/versions/'+versionId);await waitFor(()=>pageText().startsWith('Questionnaire v'));await clickTab('Statistics');await waitFor(()=>historyRequests.length===1);
 await openHistoryFilters();for(const field of ['calculator','questionnaire','from','to'])assert.equal(document.querySelector('#assessment-filter-'+field),null);
 await waitFor(()=>!document.querySelector('#assessment-filter-model').disabled);await selectOption('assessment-filter-model','v1');await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.modelVersionId===modelId);
 await openHistoryFilters();await act(async()=>filterButton('Reset').click());await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.modelVersionId===undefined);
 assert.equal(historyRequests.at(-1).params.calculatorVersionId,versionId);assert.equal(historyRequests.at(-1).params.calculatorId,calculatorId);assert.equal(historyRequests.at(-1).params.from,mondayOfWeek());
});
test('model statistics history hides all scope/date controls and preserves them when filtering feedback',async()=>{
 role='CLINICIAN';auth=authenticated();managementTransport=async config=>statisticsManagement(config);
 await mount('/calculators-management/'+calculatorId+'/versions/'+versionId+'/models/'+modelId);await waitFor(()=>pageText().startsWith('Model v'));await clickTab('Statistics');await waitFor(()=>historyRequests.length===1);
 await openHistoryFilters();for(const field of ['calculator','questionnaire','model','from','to'])assert.equal(document.querySelector('#assessment-filter-'+field),null);
 await selectOption('assessment-filter-feedback','Without feedback');await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.hasFeedback==='false');
 await act(async()=>historyButton('Clear filters').click());await waitFor(()=>historyRequests.at(-1).params.hasFeedback===undefined);
 assert.equal(historyRequests.at(-1).params.calculatorId,calculatorId);assert.equal(historyRequests.at(-1).params.calculatorVersionId,versionId);assert.equal(historyRequests.at(-1).params.modelVersionId,modelId);assert.equal(historyRequests.at(-1).params.from,mondayOfWeek());
});
test('history uses calculator table conventions, original version links and no search',async()=>{
 historyTransport=async config=>response(config,200,{items:[historyItem(),{...historyItem(modelId,true),user:{id:modelId,name:'Test submitter'}}],total:2,page:config.params.page,pageSize:config.params.pageSize,totalPages:1});
 await openHistory();
 assert.equal(container.querySelector('input[type="search"]'),null);assert.equal(container.querySelector('[aria-label="Search assessments"]'),null);
 assert.equal(historyRequests[0].params.search,undefined);assert.equal(historyRequests[0].params.sortBy,'createdAt');assert.equal(historyRequests[0].params.sortDirection,'desc');
 assert.equal(container.querySelector('thead').classList.contains('bg-muted/40'),true);
 assert.ok(container.querySelector(`a[href="/assessments/${calculatorId}"]`));assert.ok(container.querySelector(`a[href="/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}"]`));
 assert.equal(container.querySelectorAll('table:not(.sr-only) th')[3].textContent,'Submitted by');assert.equal(container.querySelectorAll('tbody tr')[0].children[3].textContent.trim(),'');assert.equal(container.querySelectorAll('tbody tr')[1].children[3].textContent.trim(),'Test submitter');assert.equal(container.querySelectorAll('tbody tr')[1].children[3].querySelector('span').title,modelId);
 assert.match(container.textContent,/68.5%/);assert.equal(historyButton('Without feedback'),undefined);assert.equal(container.querySelectorAll('tbody tr')[0].lastElementChild.textContent.trim(),'');assert.equal(container.querySelectorAll('tbody tr')[1].lastElementChild.textContent.trim(),'3');assert.deepEqual([...container.querySelectorAll('table:not(.sr-only) th')].slice(0,2).map(c=>c.textContent),['Assessment','Questionnaire']);
 assert.match(container.textContent,/1–2 of 2 assessments/);assert.equal(managementRequests.length,0,'filter options load only when opened');
});
test('history sends server pagination, both numeric/date sort directions and false feedback, resetting page',async()=>{
 historyTransport=async config=>response(config,200,{items:[historyItem()],total:31,page:config.params.page,pageSize:config.params.pageSize,totalPages:Math.ceil(31/config.params.pageSize)});
 await openHistory();await act(async()=>container.querySelector('[aria-label="Next page"]').click());await waitFor(()=>historyRequests.at(-1).params.page===2);
 await openHistoryFilters();await selectOption('assessment-filter-feedback','Without feedback');await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.hasFeedback==='false');assert.equal(historyRequests.at(-1).params.page,1);
 for(const [label,sortBy] of [['Score','score'],['Submitted','createdAt']]){
  for(const direction of ['asc','desc']){await act(async()=>[...container.querySelectorAll('th button')].find(b=>b.textContent.startsWith(label)).click());await waitFor(()=>historyRequests.at(-1).params.sortBy===sortBy&&historyRequests.at(-1).params.sortDirection===direction);assert.equal(historyRequests.at(-1).params.sortOrder,undefined);}
 }
 await selectOption('assessment-page-size','20');await waitFor(()=>historyRequests.at(-1).params.pageSize===20);assert.equal(historyRequests.at(-1).params.page,1);
 await navigate(-1);await waitFor(()=>historyRequests.at(-1).params.pageSize===10);assert.equal(new URLSearchParams(router.state.location.search).get('hasFeedback'),'false');
});
test('history filters load all calculator pages, scope options by version and apply all filters at DB',async()=>{
 managementTransport=async config=>{
  if(config.url==='/calculators')return response(config,200,{items:[{...detailFixture(),id:config.params.page===1?calculatorId:modelId,name:config.params.page===1?'Original calculator':'Other calculator'}],total:101,page:config.params.page,pageSize:100,totalPages:2,counts:{all:101,published:0,unpublished:101}});
  if(config.url.endsWith(`/versions/${versionId}`))return response(config,200,{...editorFixture(),id:versionId,calculatorId,version:3,status:'READY',decisionOptions:[{id:versionId,label:'Original decision',position:1}],modelVersions:[{...modelFixture(),id:modelId,version:7}]});
  return response(config,200,{...detailFixture(),versions:[{...versionFixture(),version:3}]});
 };
 await openHistory();await openHistoryFilters();await waitFor(()=>!document.querySelector('#assessment-filter-calculator').disabled);
 assert.equal(document.querySelector('#assessment-filter-questionnaire').disabled,true);assert.equal(document.querySelector('#assessment-filter-model').disabled,true);
 await act(async()=>filterButton('Load more calculators').click());await waitFor(()=>managementRequests.some(r=>r.url==='/calculators'&&r.params.page===2));
 await selectOption('assessment-filter-calculator','Original calculator');await waitFor(()=>!document.querySelector('#assessment-filter-questionnaire').disabled);
 await selectOption('assessment-filter-questionnaire','v3');await waitFor(()=>!document.querySelector('#assessment-filter-model').disabled);
 await selectOption('assessment-filter-model','v7');await selectOption('assessment-filter-decision','Original decision');
 await changeInput(document.querySelector('#assessment-filter-from'),'2026-12-01');await changeInput(document.querySelector('#assessment-filter-to'),'2026-12-10');
 const before=historyRequests.length;await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.length>before);
 assert.deepEqual(historyRequests.at(-1).params,{calculatorId,calculatorVersionId:versionId,modelVersionId:modelId,decisionOptionId:versionId,from:'2026-12-01',to:'2026-12-10',page:1,pageSize:10,sortBy:'createdAt',sortDirection:'desc'});
 assert.match(router.state.location.search,/modelVersionId=/);
 await openHistoryFilters();await selectOption('assessment-filter-calculator','Other calculator');
 assert.match(document.querySelector('#assessment-filter-questionnaire').textContent,/All questionnaire versions/);assert.equal(document.querySelector('#assessment-filter-model').disabled,true);
 await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.calculatorId===modelId);
 assert.equal(historyRequests.at(-1).params.calculatorVersionId,undefined);assert.equal(historyRequests.at(-1).params.modelVersionId,undefined);assert.equal(historyRequests.at(-1).params.decisionOptionId,undefined);
});
test('filter cancellation never changes the history query; Reset and Clear filters remove applied scopes',async()=>{
 await openHistory(`/assessments?calculatorId=${calculatorId}&modelVersionId=${modelId}&hasFeedback=false&from=2026-12-01&page=2`);const count=historyRequests.length;
 await openHistoryFilters();await changeInput(document.querySelector('#assessment-filter-from'),'2026-12-05');await act(async()=>filterButton('Cancel').click());
 assert.equal(historyRequests.length,count);assert.equal(historyRequests.at(-1).params.from,'2026-12-01');
 await openHistoryFilters();await act(async()=>filterButton('Reset').click());await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.calculatorId===undefined&&historyRequests.at(-1).params.page===1);
 assert.equal(historyRequests.at(-1).params.hasFeedback,undefined);assert.equal(historyRequests.at(-1).params.from,undefined);
 await openHistoryFilters();await selectOption('assessment-filter-feedback','With feedback');await act(async()=>filterButton('Apply').click());await waitFor(()=>historyRequests.at(-1).params.hasFeedback==='true');
 await act(async()=>historyButton('Clear filters').click());await waitFor(()=>historyRequests.at(-1).params.hasFeedback===undefined);
});
test('invalid history URLs do not run a fallback broad query and explicit reset recovers',async()=>{
 role='CLINICIAN';auth=authenticated();await mount('/assessments?from=2026-02-30&hasFeedback=maybe');await waitFor(()=>container.textContent.includes('filters are invalid'));
 assert.equal(historyRequests.length,0);await act(async()=>historyButton('Reset filters').click());await waitFor(()=>historyRequests.length===1);
 assert.equal(historyRequests[0].params.page,1);
});
test('history handles loading, request failure, retry, empty filters and out-of-range pages',async()=>{
 let finish;historyTransport=config=>new Promise(resolve=>{finish=()=>resolve(response(config,200,{items:[],total:0,page:1,pageSize:10,totalPages:0}));});
 role='CLINICIAN';auth=authenticated();await mount('/assessments');await waitFor(()=>!!finish);assert.match(container.textContent,/Loading assessments/);assert.equal(container.querySelector('[aria-label="Next page"]').disabled,true);
 await act(async()=>finish());await waitFor(()=>container.textContent.includes('No assessments have been submitted'));
 historyTransport=async config=>response(config,503,{message:'Internal private database error'});await act(async()=>client.invalidateQueries({queryKey:assessmentKeys.root('verified-sub')}));await waitFor(()=>container.textContent.includes('could not be loaded'));assert.equal(container.textContent.includes('Internal private database error'),false);
 historyTransport=async config=>response(config,200,{items:[],total:0,page:config.params.page,pageSize:10,totalPages:0});await act(async()=>historyButton('Try again').click());await waitFor(()=>container.textContent.includes('No assessments have been submitted'));
 await openHistoryFilters();await selectOption('assessment-filter-feedback','With feedback');await act(async()=>filterButton('Apply').click());await waitFor(()=>container.textContent.includes('No assessments match these filters'));
 historyTransport=async config=>response(config,200,{items:[],total:1,page:config.params.page,pageSize:10,totalPages:1});await navigate('/assessments?page=5');await waitFor(()=>container.textContent.includes('This page is no longer available'));
 await act(async()=>historyButton('Go to last page').click());await waitFor(()=>new URLSearchParams(router.state.location.search).get('page')==='1');
});

async function openAssessmentDetail(detail=resultDetail()) {
 role='CLINICIAN';auth=authenticated();resultTransport=async config=>response(config,200,detail);await mount('/assessments/'+calculatorId);await waitFor(()=>!!container.querySelector('[aria-label="Calculated result"]'));
}
test('assessment details show stored exact result, submitter and original version links without recalculating',async()=>{
 const detail=resultDetail();detail.score='49.9999';detail.user={id:modelId,name:'Test submitter'};await openAssessmentDetail(detail);
 assert.equal(pageText(),'Assessment details');assert.equal(container.textContent.includes(calculatorId),false);assert.match(container.textContent,/49.9999%/);assert.match(container.textContent,/Calculated original decision/);assert.match(container.textContent,/Test submitter/);
 assert.ok(container.querySelector('a[href="/assessments"]'));assert.ok(container.querySelector('a[href="/calculators-management/'+calculatorId+'/versions/'+versionId+'/models/'+modelId+'"]'));
 assert.deepEqual([...container.querySelectorAll('[role="tab"]')].map(tab=>tab.textContent),['Overview','Answers','Feedback']);assert.equal(feedbackSection(),null);
 assert.equal(resultRequests.length,1);assert.equal(managementRequests.length,0);assert.equal(questionnaireRequests.length,0);assert.equal(resultRequests[0].method,'get');
});
test('assessment answers preserve false, original question/option order, skipped and intentionally empty selections',async()=>{
 const detail=resultDetail();detail.answers=[{questionId:modelId,value:[modelId,versionId]},{questionId:versionId,value:calculatorId},{questionId:calculatorId,value:false}];
 await openAssessmentDetail(detail);await clickTab('Answers');let rows=[...container.querySelectorAll('[aria-label="Submitted answers"] > ol > li')];
 assert.match(rows[0].textContent,/Has the patient had a fever/);assert.equal(rows[0].querySelector('dd').textContent,'No');assert.equal(rows[1].querySelector('dd').textContent,'First single option');assert.deepEqual([...rows[2].querySelectorAll('li')].map(el=>el.textContent),['First multi option','Second multi option']);
 detail.answers=[{questionId:modelId,value:[]}];await act(async()=>client.invalidateQueries({queryKey:assessmentKeys.detail('verified-sub',calculatorId)}));await waitFor(()=>container.textContent.includes('None selected'));rows=[...container.querySelectorAll('[aria-label="Submitted answers"] > ol > li')];assert.equal(rows[0].querySelector('dd').textContent,'Not answered');assert.equal(rows[1].querySelector('dd').textContent,'Not answered');assert.equal(rows[2].querySelector('dd').textContent,'None selected');
 await clickTab('Overview');const submittedBy=[...container.querySelectorAll('dt')].find(el=>el.textContent==='Submitted by');assert.equal(submittedBy.nextElementSibling.textContent,'');assert.equal(container.textContent.includes('Anonymous'),false);
});
test('assessment details reuse own feedback upsert and show aggregate counts without reviewer fabrication',async()=>{
 const detail=resultDetail();await openAssessmentDetail(detail);await clickTab('Feedback');assert.match(container.querySelector('[aria-labelledby="feedback-summary-heading"]').textContent,/99/);assert.deepEqual([...container.querySelectorAll('[aria-label="Feedback by decision"] tbody tr td:last-child')].map(el=>el.textContent),['99','0']);
 resultTransport=async config=>{
  if(config.method==='put') {detail.myFeedback={id:modelId,assessmentId:calculatorId,reviewerId:calculatorId,decisionOptionId:JSON.parse(config.data).decisionOptionId,createdAt:audit.createdAt,updatedAt:audit.updatedAt};return response(config,200,detail.myFeedback);}
  return response(config,200,detail);
 };
 await act(async()=>[...feedbackSection().querySelectorAll('label')].find(el=>el.textContent==='Independent decision').click());await act(async()=>feedbackButton('Submit feedback').click());await waitFor(()=>!!feedbackButton('Save changes') && feedbackButton('Save changes').disabled);
 assert.equal(resultRequests.filter(r=>r.method==='put').length,1);assert.match(feedbackSection().textContent,/Independent decision/);await clickTab('Overview');assert.match(container.textContent,/Calculated original decision/);assert.equal([...container.querySelectorAll('dt')].find(el=>el.textContent==='Your feedback').nextElementSibling.textContent,'Independent decision');assert.equal(resultRequests.some(r=>r.method==='delete'||r.method==='post'),false);
});
for(const status of [401,403,404,503])test('assessment details handle '+status+' safely and retry only transient reads',async()=>{
 role='CLINICIAN';auth=authenticated();resultTransport=async config=>response(config,status,{message:'Private internals'});await mount('/assessments/'+calculatorId);await waitFor(()=>!!container.querySelector('[role="alert"]'));assert.equal(container.textContent.includes('Private internals'),false);assert.equal(container.querySelector('[role="tablist"]'),null);
 const retry=historyButton('Try again');assert.equal(!!retry,status===503);if(retry){resultTransport=async config=>response(config,200,resultDetail());await act(async()=>retry.click());await waitFor(()=>!!container.querySelector('[aria-label="Calculated result"]'));}
});
test('invalid assessment details IDs never query and pending details show skeletons',async()=>{
 role='CLINICIAN';auth=authenticated();await mount('/assessments/not-a-uuid');await waitFor(()=>pageText()==='Assessment not found');assert.equal(resultRequests.length,0);
 let finish;resultTransport=config=>new Promise(resolve=>{finish=()=>resolve(response(config,200,resultDetail()));});await navigate('/assessments/'+calculatorId);await waitFor(()=>!!finish);assert.ok(container.querySelector('[aria-label="Loading assessment"] [data-slot="skeleton"]'));await act(async()=>finish());await waitFor(()=>!!container.querySelector('[aria-label="Calculated result"]'));
});

test('feedback tab puts Your feedback first and displays all decision summary rows without pagination',async()=>{
 const detail=resultDetail();detail.modelVersion.calculatorVersion.decisionOptions=Array.from({length:13},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),label:'Decision '+(i+1),position:i+1}));detail.feedbackSummary=detail.modelVersion.calculatorVersion.decisionOptions.map((option,i)=>({decisionOptionId:option.id,count:i+1}));await openAssessmentDetail(detail);await clickTab('Feedback');
 const panel=container.querySelector('[role="tabpanel"]:not([hidden])');assert.deepEqual([...panel.querySelectorAll('h2')].map(el=>el.textContent.trim().split(/\s{2,}/)[0]).map(text=>text.replace(/\s*91$/,'')),['Your feedback','Feedback summary']);assert.match(panel.textContent,/help improve future calculation models/);
 const summary=container.querySelector('[aria-labelledby="feedback-summary-heading"]');assert.equal(summary.querySelectorAll('tbody tr').length,13);assert.equal(summary.querySelector('button'),null);assert.equal(summary.querySelector('[role="combobox"]'),null);assert.equal(summary.querySelectorAll('tbody tr')[12].querySelector('td').textContent,'Decision 13');
});

for (const [scope, path, summary] of [
  ['calculator', '/calculators-management/'+calculatorId, {totalSubmitted:1240,totalWithFeedback:312}],
  ['questionnaire', '/calculators-management/'+calculatorId+'/versions/'+versionId, {totalSubmitted:27,totalWithFeedback:8}],
  ['model', '/calculators-management/'+calculatorId+'/versions/'+versionId+'/models/'+modelId, {totalSubmitted:0,totalWithFeedback:0}],
]) {
  test(scope+' Overview shows its all-time assessment summary without fetching statistics', async () => {
    role='CLINICIAN'; auth=authenticated();
    managementTransport=async config=>response(config,200,
      config.url.includes('/models/') ? {...modelFixture(),assessmentSummary:summary} :
      config.url.includes('/versions/') ? {...editorFixture(),status:'READY',assessmentSummary:summary} :
      {...detailFixture(),assessmentSummary:summary});
    await mount(path);
    await waitFor(()=>[...container.querySelectorAll('dt')].some(el=>el.textContent==='Total assessments'));
    const labels=[...container.querySelectorAll('dt')];
    const values=['Total assessments','With feedback'].map(label=>labels.find(el=>el.textContent===label).nextElementSibling.textContent);
    assert.deepEqual(values,[summary.totalSubmitted,summary.totalWithFeedback].map(n=>new Intl.NumberFormat('en-US').format(n)));
    assert.equal([...container.querySelectorAll('h2')].some(el=>el.textContent==='Assessments'),false);
    assert.equal(managementRequests.some(r=>r.url.includes('/assessments')),false);
  });
}

test('calculator Overview shows a Published badge only for published calculators', async()=>{
 role='CLINICIAN';auth=authenticated();
 managementTransport=async config=>response(config,200,{...detailFixture(),publicModelVersionId:modelId,publication:{calculatorVersionId:versionId,version:1,modelVersionId:modelId,modelVersion:1}});
 await mount('/calculators-management/'+calculatorId);
 await waitFor(()=>[...container.querySelectorAll('dt')].some(el=>el.textContent==='Publication'));
 const field=[...container.querySelectorAll('dt')].find(el=>el.textContent==='Publication').nextElementSibling;
 assert.equal(field.textContent,'Published');
 assert.ok(field.querySelector('[data-slot="badge"]'));
 assert.ok(container.querySelector('#publication-questionnaire'));
});

test('calculator rename dialog cancels without writing and resets when reopened',async()=>{
 role='CLINICIAN';auth=authenticated();
 await mount('/calculators-management/'+calculatorId);
 const edit=()=>[...container.querySelectorAll('button')].find(el=>el.textContent==='Edit');
 await waitFor(()=>!!edit());
 await act(async()=>edit().click());
 await waitFor(()=>!!document.querySelector('#calculator-detail-name'));
 await changeInput(document.querySelector('#calculator-detail-name'),'Unsaved name');
 await act(async()=>[...document.querySelectorAll('[role="dialog"] button')].find(el=>el.textContent==='Cancel').click());
 await waitFor(()=>!document.querySelector('[role="dialog"]'));
 assert.equal(managementRequests.some(r=>r.method==='patch'),false);
 await act(async()=>edit().click());
 await waitFor(()=>!!document.querySelector('#calculator-detail-name'));
 assert.equal(document.querySelector('#calculator-detail-name').value,'Clinical score');
});

test('publication loads models for the selected questionnaire, blocks drafts and clears stale selection', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  const secondVersion = '96122e75-2bc8-4377-a782-df7600a11013';
  let calculator = { ...detailFixture(), versions: [versionFixture(), { ...versionFixture(), id: secondVersion, version: 2 }] };
  managementTransport = async config => {
    if (config.url.endsWith('/publication')) {
      const body = JSON.parse(config.data);
      calculator = { ...calculator, publicModelVersionId: body.modelVersionId, publication: body.modelVersionId ? { calculatorVersionId: versionId, version: 1, modelVersionId: modelId, modelVersion: 1 } : null };
      return response(config, 200, calculator);
    }
    if (config.url.includes('/versions/')) {
      const selected = config.url.endsWith(secondVersion) ? secondVersion : versionId;
      return response(config, 200, { ...versionFixture(), id: selected, questions: [], decisionOptions: [], modelVersions: selected === versionId ? [
        { id: modelId, calculatorVersionId: versionId, version: 1, status: 'READY', source: 'MANUAL', parentModelId: null, trainingRunId: null, ...audit },
        { id: secondVersion, calculatorVersionId: versionId, version: 2, status: 'DRAFT', source: 'MANUAL', parentModelId: null, trainingRunId: null, ...audit },
      ] : [] });
    }
    return response(config, 200, calculator);
  };
  await mount(`/calculators-management/${calculatorId}`);
  await waitFor(() => !!container.querySelector('#publication-questionnaire'));
  await selectOption('publication-questionnaire', 'v1 · Ready');
  await waitFor(() => !container.querySelector('#publication-model').disabled);
  await act(async () => container.querySelector('#publication-model').click());
  await waitFor(() => !!document.querySelector('[role="option"][aria-disabled="true"]'));
  assert.equal([...document.querySelectorAll('[role="option"]')].find(el => el.textContent === 'v2 · Draft').getAttribute('aria-disabled'), 'true');
  await act(async () => [...document.querySelectorAll('[role="option"]')].filter(el => el.textContent === 'v1 · Ready').at(-1).click());
  const confirm = () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Confirm');
  await waitFor(() => confirm().disabled === false);
  await act(async () => confirm().click());
  await waitFor(() => !!calculator.publication);
  await waitFor(() => document.body.textContent.includes('Calculator published.'));
  assert.deepEqual(JSON.parse(managementRequests.find(config => config.method === 'put').data), { modelVersionId: modelId });
  await clickTab('Questionnaire');
  assert.equal(container.querySelector('table:not(.sr-only) tbody tr td:nth-child(3)').textContent, 'Published');
  assert.equal(container.querySelector('table:not(.sr-only) tbody tr td:nth-child(4) a').textContent, 'v1');
  assert.equal(container.querySelector('table:not(.sr-only) tbody tr td:nth-child(4) a').getAttribute('href'), `/calculators-management/${calculatorId}/versions/${versionId}/models/${modelId}`);
  await clickTab('Overview');
  await selectOption('publication-questionnaire', 'v2 · Ready');
  await waitFor(() => container.textContent.includes('No models available for this questionnaire.'));
  assert.equal(confirm().disabled, true);
  assert.equal(container.querySelector('#publication-model [data-slot="select-value"]').textContent, 'Select model');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Unpublish').click());
  await waitFor(() => calculator.publication === null);
  assert.deepEqual(JSON.parse(managementRequests.filter(config => config.method === 'put').at(-1).data), { modelVersionId: null });
});


test('publication errors preserve selection and model errors can be retried', async () => {
  role = 'CLINICIAN'; auth = authenticated();
  let failModels = true;
  const calculator = { ...detailFixture(), versions: [versionFixture()] };
  managementTransport = async config => {
    if (config.url.endsWith('/publication')) return response(config, 409, { field: 'modelVersionId', message: 'This model is no longer Ready.' });
    if (config.url.includes('/versions/')) return failModels
      ? response(config, 503, { message: 'Models are temporarily unavailable.' })
      : response(config, 200, { ...versionFixture(), questions: [], decisionOptions: [], modelVersions: [{ id: modelId, calculatorVersionId: versionId, version: 1, status: 'READY', source: 'MANUAL', parentModelId: null, trainingRunId: null, ...audit }] });
    return response(config, 200, calculator);
  };
  await mount(`/calculators-management/${calculatorId}`);
  await waitFor(() => !!container.querySelector('#publication-questionnaire'));
  await selectOption('publication-questionnaire', 'v1 · Ready');
  await waitFor(() => container.textContent.includes('Models are temporarily unavailable.'));
  assert.equal(container.querySelector('#publication-model').disabled, true);
  failModels = false;
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Retry models').click());
  await waitFor(() => !container.querySelector('#publication-model').disabled);
  await selectOption('publication-model', 'v1 · Ready');
  await waitFor(() => ![...container.querySelectorAll('button')].find(el => el.textContent === 'Confirm').disabled);
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Confirm').click());
  await waitFor(() => container.textContent.includes('This model is no longer Ready.'));
  assert.equal(container.querySelector('#publication-model').getAttribute('aria-invalid'), 'true');
  assert.match(container.querySelector('#publication-model').textContent, /v1/);
});

