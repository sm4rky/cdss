import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<html><body></body></html>', {
  url: 'http://localhost/',
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createElement: h, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query');
const { AuthContext } = await import('react-oidc-context');
const { apiClient } = await import('@/api/api-client.ts');
const hooks = await import('@/hooks/use-calculator-management.ts');
const c = '342bc219-009c-4be8-899a-a3c4d4a03fc3';
const v = 'cb8230fd-5ee5-4efa-ad0e-96a0d005aa4c';
const calculator = {
  assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 },
  id: c,
  name: 'Synthetic',
  versions: [],
  publication: null,
  publicModelVersionId: null,
  createdAt: '2026-12-08T12:00:00.000Z',
  updatedAt: '2026-12-08T12:00:00.000Z',
  createdBy: c,
  updatedBy: c,
};
const original = apiClient.defaults.adapter;
let root, client, container, state, auth, requests, role, props;
function Harness({ page = 1 }) {
  state = {
    list: hooks.useManagedCalculators({ page, pageSize: 10 }),
    detail: hooks.useCalculator(c),
    rename: hooks.useRenameCalculator(c),
    publish: hooks.useCalculatorPublication(c),
  };
  return null;
}
function tree() {
  return h(
    AuthContext.Provider,
    { value: auth },
    h(QueryClientProvider, { client }, h(Harness, props)),
  );
}
async function wait(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  assert.ok(check(), 'Hook did not settle');
}
async function mount(account = 'CLINICIAN') {
  role = account;
  requests = [];
  props = { page: 1 };
  auth = {
    isLoading: false,
    isAuthenticated: account !== 'anonymous',
    user:
      account === 'anonymous'
        ? null
        : { access_token: 'synthetic', profile: { sub: 'subject-a' } },
    signinSilent: async () => null,
  };
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  let record = structuredClone(calculator);
  apiClient.defaults.adapter = async (config) => {
    requests.push(config);
    let data;
    if (config.url === '/auth/me') data = { id: c, name: 'Synthetic', role };
    else if (config.method === 'patch')
      data = record = { ...record, ...JSON.parse(config.data) };
    else if (config.url.endsWith('/publication')) data = { ...record };
    else if (config.url === `/calculators/${c}`)
      data = { ...record, versions: [] };
    else
      data = {
        items: config.url === '/calculators' ? [record] : [],
        total: 1,
        counts: { all: 1, published: 0, unpublished: 1 },
        page: config.params.page,
        pageSize: config.params.pageSize,
        totalPages: 1,
      };
    return { config, data, status: 200, statusText: '', headers: {} };
  };
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(tree());
  });
}
afterEach(async () => {
  await act(async () => {
    root?.unmount();
    client?.clear();
  });
  container?.remove();
  apiClient.defaults.adapter = original;
});
test('page and subject scoped keys normalize defaults without exposing tokens', () => {
  assert.deepEqual(
    hooks.calculatorManagementKeys.list('a'),
    hooks.calculatorManagementKeys.list('a', { page: 1, pageSize: 10 }),
  );
  assert.notDeepEqual(
    hooks.calculatorManagementKeys.list('a', { page: 1 }),
    hooks.calculatorManagementKeys.list('a', { page: 2 }),
  );
  assert.notDeepEqual(
    hooks.calculatorManagementKeys.list('a'),
    hooks.calculatorManagementKeys.list('b'),
  );
});
test('verified clinician hooks load paginated calculators and full calculator details and keep page caches separate', async () => {
  await mount();
  await wait(() => state.list.isSuccess && state.detail.isSuccess);
  assert.equal(state.list.data.items[0].id, c);
  assert.deepEqual(
    requests.filter((r) => r.url === '/calculators').map((r) => r.params),
    [
      {
        page: 1,
        pageSize: 10,
        publication: 'all',
        sortBy: 'name',
        sortOrder: 'asc',
      },
    ],
  );
  props = { page: 2 };
  await act(async () => {
    root.render(tree());
  });
  await wait(() => state.list.isSuccess && state.list.data.page === 2);
  assert.equal(
    client.getQueryData(
      hooks.calculatorManagementKeys.list('subject-a', { page: 1 }),
    ).page,
    1,
  );
  assert.equal(
    client.getQueryData(
      hooks.calculatorManagementKeys.list('subject-a', { page: 2 }),
    ).page,
    2,
  );
});
for (const account of ['PUBLIC', 'anonymous'])
  test(`${account} cannot trigger management queries or mutations`, async () => {
    await mount(account);
    if (account === 'PUBLIC')
      await wait(() => requests.some((r) => r.url === '/auth/me'));
    await act(async () => {
      await assert.rejects(state.rename.mutateAsync({ name: 'Denied' }));
    });
    assert.equal(
      requests.some((r) => r.url.startsWith('/calculators')),
      false,
    );
  });
test('rename and unpublish refresh management pages and invalidate public cache', async () => {
  await mount();
  await wait(() => state.list.isSuccess && state.detail.isSuccess);
  client.setQueryData(['calculators', 'public'], []);
  const before = requests.filter((r) => r.url === '/calculators').length;
  await act(async () => {
    await state.rename.mutateAsync({ name: 'Renamed' });
  });
  assert.equal(
    client.getQueryData(
      hooks.calculatorManagementKeys.calculator('subject-a', c),
    ).name,
    'Renamed',
  );
  assert.ok(requests.filter((r) => r.url === '/calculators').length > before);
  assert.equal(
    client.getQueryState(['calculators', 'public']).isInvalidated,
    true,
  );
  await act(async () => {
    await state.publish.mutateAsync({ modelVersionId: null });
  });
  assert.deepEqual(
    JSON.parse(requests.find((r) => r.url.endsWith('/publication')).data),
    { modelVersionId: null },
  );
});
test('an account change never displays another account page cache', async () => {
  await mount();
  await wait(() => state.list.isSuccess);
  const existing = client.getQueryData(
    hooks.calculatorManagementKeys.list('subject-a'),
  );
  auth = { ...auth, user: { ...auth.user, profile: { sub: 'subject-b' } } };
  await act(async () => {
    root.render(tree());
  });
  await wait(() => state.list.isSuccess);
  assert.ok(
    client.getQueryData(hooks.calculatorManagementKeys.list('subject-b')),
  );
  assert.equal(
    client.getQueryData(hooks.calculatorManagementKeys.list('subject-a')),
    existing,
  );
});

test('in-flight mutations remain scoped to the account that started them', async () => {
  await mount();
  await wait(() => state.list.isSuccess);
  const normal = apiClient.defaults.adapter;
  let release;
  apiClient.defaults.adapter = async (config) =>
    config.method === 'patch'
      ? new Promise((resolve) => {
          release = () => resolve(normal(config));
        })
      : normal(config);
  let pending;
  await act(async () => {
    pending = state.rename.mutateAsync({ name: 'Old account rename' });
  });
  await wait(() => !!release);
  auth = { ...auth, user: { ...auth.user, profile: { sub: 'subject-b' } } };
  await act(async () => {
    root.render(tree());
  });
  await wait(() => state.list.isSuccess);
  await act(async () => {
    release();
    await pending;
  });
  assert.equal(
    client.getQueryData(
      hooks.calculatorManagementKeys.calculator('subject-a', c),
    ).name,
    'Old account rename',
  );
  assert.equal(
    client.getQueryData(
      hooks.calculatorManagementKeys.calculator('subject-b', c),
    ).name,
    'Synthetic',
  );
});

test('calculator list query keys separate search, publication and sort and normalize search', () => {
  const key = hooks.calculatorManagementKeys.list;
  assert.deepEqual(
    key('a', { search: ' stroke ' }),
    key('a', { search: 'stroke' }),
  );
  for (const query of [
    { search: 'stroke' },
    { publication: 'published' },
    { sortBy: 'updatedAt' },
    { sortOrder: 'desc' },
  ])
    assert.notDeepEqual(key('a'), key('a', query));
});
