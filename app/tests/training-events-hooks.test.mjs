import { after, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as f from './training-fixtures.mjs';
const dom = new JSDOM('<html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createElement: h, act, StrictMode } = await import('react');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query');
const { AuthContext } = await import('react-oidc-context');
const { apiClient } = await import('@/api/api-client.ts');
const { useTrainingEvents } = await import('@/hooks/use-training-events.ts');
const { useTrainingRuns, useTrainingRun, trainingKeys } =
  await import('@/hooks/use-training.ts');
const { calculatorManagementKeys } =
  await import('@/hooks/use-calculator-management.ts');
const originalFetch = globalThis.fetch,
  originalAdapter = apiClient.defaults.adapter;
let root,
  client,
  container,
  auth,
  role,
  props,
  reads,
  streams,
  state,
  backend,
  renewals,
  renew,
  failStream,
  delayed;
function Harness() {
  useTrainingEvents(props.enabled);
  state = {
    list: useTrainingRuns({ page: props.page }),
    detail: useTrainingRun(props.id),
  };
  return h(
    'p',
    null,
    state.detail.data?.status,
    state.list.data?.items[0]?.status,
  );
}
function tree() {
  const child = h(
    AuthContext.Provider,
    { value: auth },
    h(QueryClientProvider, { client }, h(Harness)),
  );
  return props.strict ? h(StrictMode, null, child) : child;
}
async function render() {
  await act(async () => root.render(tree()));
}
async function wait(check) {
  for (let i = 0; i < 160; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  assert.ok(check(), 'SSE hook did not settle');
}
function send(index, type, data = {}) {
  streams[index].writer.enqueue(
    new TextEncoder().encode(
      `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`,
    ),
  );
}
async function mount(accountRole = 'CLINICIAN', overrides = {}) {
  role = accountRole;
  props = { enabled: true, page: 1, id: f.id, ...overrides };
  reads = [];
  streams = [];
  renewals = 0;
  failStream = null;
  delayed = false;
  backend = structuredClone(f.detail);
  renew = async () => null;
  auth = {
    isLoading: false,
    isAuthenticated: role !== 'anonymous',
    user:
      role === 'anonymous'
        ? null
        : {
            access_token: 'token',
            refresh_token: 'refresh',
            profile: { sub: 'alice' },
          },
    signinSilent: async () => {
      renewals++;
      return renew();
    },
  };
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  apiClient.defaults.adapter = async (config) => {
    reads.push(config);
    if (config.url === '/auth/me')
      return {
        config,
        data: { id: f.c, name: 'Clinician', role },
        status: 200,
        headers: {},
      };
    if (delayed && config.url === `/training-runs/${f.id}`) {
      delayed = false;
      return new Promise((_resolve, reject) =>
        config.signal.addEventListener(
          'abort',
          () => reject(new Error('Aborted')),
          { once: true },
        ),
      );
    }
    return {
      config,
      data:
        config.url === '/training-runs'
          ? {
              ...f.page,
              page: config.params.page,
              items: [{ ...f.summary, status: backend.status }],
            }
          : backend,
      status: 200,
      headers: {},
    };
  };
  globalThis.fetch = async (url, init) => {
    const status = failStream?.(init.headers.Authorization);
    if (status)
      return new Response('{}', {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    let writer;
    const body = new ReadableStream({
      start(c) {
        writer = c;
      },
    });
    const stream = { url, init, writer };
    streams.push(stream);
    init.signal.addEventListener(
      'abort',
      () => {
        try {
          writer.error(new DOMException('Aborted', 'AbortError'));
        } catch {}
      },
      { once: true },
    );
    return new Response(body, {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  };
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await render();
}
afterEach(async () => {
  await act(async () => root?.unmount());
  client?.clear();
  container?.remove();
  globalThis.fetch = originalFetch;
  apiClient.defaults.adapter = originalAdapter;
});
after(() => dom.window.close());
test('ready refreshes only current-account training lists/details; heartbeat and bad payloads do nothing', async () => {
  await mount();
  await wait(
    () =>
      streams.length === 1 && state.list.isSuccess && state.detail.isSuccess,
  );
  const other = trainingKeys.list('bob'),
    otherDetail = trainingKeys.detail('bob', f.id),
    preview = trainingKeys.preview('alice', f.body),
    models = calculatorManagementKeys.questionnaire('alice', f.c, f.v);
  for (const key of [other, otherDetail, preview, models])
    client.setQueryData(key, {});
  const before = reads.length;
  await act(async () => send(0, 'ready'));
  await wait(
    () =>
      reads.length > before && state.list.isSuccess && state.detail.isSuccess,
  );
  for (const key of [other, otherDetail, preview, models])
    assert.equal(client.getQueryState(key).isInvalidated, false);
  const settled = reads.length;
  await act(async () => {
    send(0, 'heartbeat');
    send(0, 'training-run.status-changed', {
      trainingRunId: 'invalid',
      status: 'SUCCEEDED',
    });
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 15));
  });
  assert.equal(reads.length, settled);
});
test('status events refetch actual backend state/report and leave unrelated active details unchanged', async () => {
  await mount();
  await wait(
    () =>
      streams.length === 1 && state.list.isSuccess && state.detail.isSuccess,
  );
  backend = { ...backend, status: 'CANCELLED', report: null };
  await act(async () =>
    send(0, 'training-run.status-changed', {
      trainingRunId: f.id,
      status: 'SUCCEEDED',
    }),
  );
  await wait(
    () =>
      state.detail.data?.status === 'CANCELLED' &&
      state.list.data?.items[0].status === 'CANCELLED',
  );
  assert.equal(state.detail.data.report, null);
  const detailReads = reads.filter(
    (r) => r.url === `/training-runs/${f.id}`,
  ).length;
  await act(async () =>
    send(0, 'training-run.status-changed', {
      trainingRunId: f.c,
      status: 'RUNNING',
    }),
  );
  await wait(() => state.list.isSuccess && !state.list.isFetching);
  assert.equal(
    reads.filter((r) => r.url === `/training-runs/${f.id}`).length,
    detailReads,
  );
});
test('ready replaces a pending initial read so a missed completion cannot leave stale data', async () => {
  await mount();
  await wait(() => streams.length === 1 && state.detail.isSuccess);
  await act(async () => {
    client.removeQueries({ queryKey: trainingKeys.detail('alice', f.id) });
    delayed = true;
    props = { ...props, id: f.c };
  });
  await render();
  props = { ...props, id: f.id };
  await render();
  await wait(() => reads.at(-1)?.url === `/training-runs/${f.id}`);
  backend = {
    ...backend,
    status: 'FAILED',
    errorCode: 'TRAINING_ERROR',
    report: null,
  };
  await act(async () => send(0, 'ready'));
  await wait(
    () => state.detail.isSuccess && state.detail.data.status === 'FAILED',
  );
});
for (const role of ['PUBLIC', 'anonymous'])
  test(`${role} never opens an SSE connection`, async () => {
    await mount(role);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(streams.length, 0);
  });
test('query/filter changes keep one stream; token rotation/account change/logout abort old streams', async () => {
  await mount();
  await wait(() => streams.length === 1);
  props = { ...props, page: 2, id: f.c };
  await render();
  await wait(() => state.list.isSuccess);
  assert.equal(streams.length, 1);
  auth = { ...auth, user: { ...auth.user, access_token: 'renewed' } };
  await render();
  await wait(() => streams.length === 2);
  assert.equal(streams[0].init.signal.aborted, true);
  assert.equal(streams[1].init.headers.Authorization, 'Bearer renewed');
  auth = {
    ...auth,
    user: { ...auth.user, access_token: 'bob-token', profile: { sub: 'bob' } },
  };
  await render();
  await wait(() => streams.length === 3);
  assert.equal(streams[1].init.signal.aborted, true);
  auth = { ...auth, isAuthenticated: false, user: null };
  await render();
  assert.equal(streams[2].init.signal.aborted, true);
});
test('StrictMode and route unmount never leave duplicate active streams', async () => {
  await mount('CLINICIAN', { strict: true });
  await wait(() => streams.some((s) => !s.init.signal.aborted));
  assert.equal(streams.filter((s) => !s.init.signal.aborted).length, 1);
  props = { ...props, enabled: false };
  await render();
  assert.equal(streams.filter((s) => !s.init.signal.aborted).length, 0);
});
test('401 renews once and token changes reconnect; repeated unauthorized renewal does not loop', async () => {
  await mount('CLINICIAN', { enabled: false });
  await wait(() => state.detail.isSuccess);
  const attempts = [];
  failStream = (header) => {
    attempts.push(header);
    return 401;
  };
  renew = async () => {
    auth = { ...auth, user: { ...auth.user, access_token: 'renewed' } };
    root.render(tree());
    return auth.user;
  };
  props = { ...props, enabled: true };
  await render();
  await wait(() => attempts.length === 2);
  assert.equal(renewals, 1);
  assert.deepEqual(attempts, ['Bearer token', 'Bearer renewed']);
  assert.equal(streams.length, 0);
});
test('successful silent renewal opens a stream with the new token and resumes synchronization', async () => {
  await mount('CLINICIAN', { enabled: false });
  await wait(() => state.detail.isSuccess);
  failStream = (header) => (header === 'Bearer token' ? 401 : null);
  renew = async () => {
    auth = { ...auth, user: { ...auth.user, access_token: 'renewed' } };
    root.render(tree());
    return auth.user;
  };
  props = { ...props, enabled: true };
  await render();
  await wait(() => streams.length === 1);
  assert.equal(renewals, 1);
  assert.equal(streams[0].init.headers.Authorization, 'Bearer renewed');
  await act(async () => send(0, 'ready'));
  await wait(() => state.detail.isSuccess && !state.detail.isFetching);
});
test('403 stops without refreshing, and unmount during refresh prevents reconnect', async () => {
  await mount('CLINICIAN', { enabled: false });
  await wait(() => state.detail.isSuccess);
  let attempts = 0;
  failStream = () => {
    attempts++;
    return 403;
  };
  props = { ...props, enabled: true };
  await render();
  await wait(() => attempts === 1);
  assert.equal(renewals, 0);
  props = { ...props, enabled: false };
  await render();
  failStream = () => 401;
  let finish;
  renew = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  props = { ...props, enabled: true };
  await render();
  await wait(() => renewals === 1);
  await act(async () => root.unmount());
  root = null;
  await act(async () => finish(auth.user));
  assert.equal(streams.length, 0);
});
