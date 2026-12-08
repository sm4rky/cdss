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
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.FormData = dom.window.FormData;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
});

const { createElement: h, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, RouterProvider, matchRoutes } =
  await import('react-router-dom');
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query');
const { AuthContext } = await import('react-oidc-context');
const { apiClient } = await import('@/api/api-client.ts');
const { routes } = await import('@/app/routes.tsx');
const { CalculatorQuestionPage } =
  await import('@/pages/calculator-question-page.tsx');
const { getPostLoginDestination } = await import('@/lib/auth-callback.ts');

const publicRoutes = [
  ['/calculators', 'Clinical Decision Support'],
  ['/calculators/c1/versions/v1/questions/1', 'Calculator question'],
  ['/results/a1', 'Calculator result'],
];
const clinicianRoutes = [
  ['/calculators-management', 'Calculator management'],
  ['/calculators-management/c1', 'Calculator details'],
  ['/calculators-management/c1/versions/v1', 'Questionnaire version details'],
  ['/calculators-management/c1/versions/v1/edit', 'Questionnaire builder'],
  ['/calculators-management/c1/versions/v1/models/m1', 'Model version details'],
  [
    '/calculators-management/c1/versions/v1/models/m1/edit',
    'Model weight editor',
  ],
  ['/assessments', 'Assessment history'],
  ['/assessments/a1', 'Assessment details'],
  ['/training', 'Training runs'],
  ['/training/new', 'Training configuration'],
  ['/training/t1', 'Training run details'],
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

function pageText() {
  return container.querySelector('h1')?.textContent ?? container.textContent;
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
    h(QueryClientProvider, { client }, h(RouterProvider, { router })),
  );
}

async function mount(path, entries = [path]) {
  client = new QueryClient();
  router = createMemoryRouter(routes, { initialEntries: entries });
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
  requests = [];
  publicRequests = [];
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
    if (config.url === '/calculators/public') {
      publicRequests.push(config);
      return publicTransport(config);
    }
    requests.push(config);
    return transport(config);
  };
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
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
  await waitFor(() => pageText() === 'Calculator question');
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
  assert.equal(container.textContent, '');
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
  assert.equal(container.textContent, '');
  assert.equal(
    router.state.location.pathname,
    '/calculators-management/c1/versions/v1/models/m1/edit',
  );
  await act(async () => {
    release();
  });
  await waitFor(() => pageText() === 'Model weight editor');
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
  await waitFor(() => pageText() === 'Training run details');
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
  assert.equal(container.textContent, '');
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
    assert.equal(container.textContent, 'Not Found');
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
  test(`${state} uses one question route and component for every position`, async () => {
    role = state === 'anonymous' ? 'PUBLIC' : state;
    if (state !== 'anonymous') auth = authenticated();
    const pathFor = (position) =>
      `/calculators/abc/versions/version-id-xyz/questions/${position}`;
    const questionRoute = matchRoutes(routes, pathFor(1)).at(-1).route;
    assert.equal(questionRoute.element.type, CalculatorQuestionPage);
    await mount(pathFor(1));

    for (const position of ['1', '2', '3', '100000']) {
      const path = pathFor(position);
      await navigate(path);
      await waitFor(() => pageText() === 'Calculator question');
      assert.equal(router.state.location.pathname, path);
      assert.equal(matchRoutes(routes, path).at(-1).route, questionRoute);
      assert.deepEqual(router.state.matches.at(-1).params, {
        id: 'abc',
        versionId: 'version-id-xyz',
        position,
      });
    }
    assert.equal(requests.length, state === 'anonymous' ? 0 : 1);
  });
}
