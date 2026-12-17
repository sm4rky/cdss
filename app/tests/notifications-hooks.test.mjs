import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { AxiosError } from 'axios';
import * as f from './notification-fixtures.mjs';
const dom = new JSDOM('<html><body></body></html>', { url: 'http://localhost/' });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createElement: h, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { AuthContext } = await import('react-oidc-context');
const { apiClient } = await import('@/api/api-client.ts');
const hooks = await import('@/hooks/use-notifications.ts');
const pushHooks = await import('@/hooks/use-push.ts');
const original = apiClient.defaults.adapter;
let root, client, container, state, auth, props, requests, role, authError, readAt, delayPage;
function Harness() {
  state = {
    config: pushHooks.usePushConfig({ enabled: props.enabled }),
    list: hooks.useNotifications({ page: props.page }, { enabled: props.enabled }),
    register: pushHooks.useRegisterPushSubscription(),
    unregister: pushHooks.useUnregisterPushSubscription(),
    read: hooks.useMarkNotificationRead(),
  };
  return null;
}
async function render() {
  await act(async () => root.render(h(AuthContext.Provider, { value: auth }, h(QueryClientProvider, { client }, h(Harness)))));
}
async function wait(check) {
  for (let i = 0; i < 150; i++) {
    if (check()) return;
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  }
  assert.ok(check(), 'Notification hook did not settle');
}
async function mount(accountRole = 'PUBLIC', options = {}) {
  role = accountRole; authError = options.authError; readAt = null; delayPage = options.delayPage;
  requests = []; props = { page: 1, enabled: true, ...options };
  auth = {
    isLoading: options.loading ?? false, isAuthenticated: role !== 'anonymous',
    user: role === 'anonymous' ? null : { access_token: options.emptyToken ? '' : 'token-alice', profile: { sub: 'alice' } },
  };
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  apiClient.defaults.adapter = async config => {
    requests.push(config);
    let data, status = 200;
    if (config.url === '/auth/me') {
      if (authError) throw new AxiosError('Account unavailable', 'ERR_BAD_RESPONSE', config, undefined, { status: authError, data: {} });
      data = { id: f.userId, name: 'Example', role };
    } else if (config.url === '/push/config') data = f.config;
    else if (config.url === '/push/subscriptions') { data = config.method === 'delete' ? undefined : f.registered; status = config.method === 'delete' ? 204 : 200; }
    else if (config.url.endsWith('/read')) { readAt = f.timestamp; data = f.read; }
    else if (config.url === '/notifications') {
      if (config.params.page === delayPage) return new Promise((_resolve, reject) => config.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
      data = { ...f.page, page: config.params.page, items: config.params.page > 1 ? [] : [{ ...f.notification, readAt }] };
    } else assert.fail('Unexpected HTTP operation');
    return { config, data, status, statusText: '', headers: {} };
  };
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await render();
}
afterEach(async () => {
  await act(async () => { root?.unmount(); client?.clear(); });
  container?.remove(); apiClient.defaults.adapter = original;
});

test('query keys normalize pagination and isolate subjects without tokens or subscription secrets', () => {
  const k = hooks.notificationKeys;
  assert.deepEqual(k.list('a'), k.list('a', { page: 1, pageSize: 10 }));
  for (const query of [{ page: 2 }, { pageSize: 25 }]) assert.notDeepEqual(k.list('a'), k.list('a', query));
  assert.notDeepEqual(k.list('a'), k.list('b'));
  assert.notDeepEqual(pushHooks.pushKeys.config('a'), pushHooks.pushKeys.config('b'));
});

for (const userRole of ['PUBLIC', 'CLINICIAN']) test(`${userRole} can read config/inbox and perform all three mutations`, async () => {
  await mount(userRole); await wait(() => state.config.isSuccess && state.list.isSuccess);
  assert.equal(requests.filter(r => r.url === '/auth/me').length, 1);
  const scopedOther = hooks.notificationKeys.list('bob'); client.setQueryData(scopedOther, f.page);
  const laterPage = hooks.notificationKeys.list('alice', { page: 2 }); client.setQueryData(laterPage, { ...f.page, items: [], page: 2 });
  await act(async () => { assert.deepEqual(await state.register.mutateAsync(f.request), f.registered); });
  await act(async () => { assert.equal(await state.unregister.mutateAsync({ endpoint: f.request.endpoint }), undefined); });
  await act(async () => { assert.deepEqual(await state.read.mutateAsync(f.id), f.read); });
  await wait(() => state.list.data?.items[0].readAt === f.timestamp);
  assert.equal(client.getQueryState(laterPage).isInvalidated, true);
  assert.equal(client.getQueryState(scopedOther).isInvalidated, false);
  assert.ok(requests.filter(r => r.url !== '/auth/me').every(r => r.headers.get('Authorization') === 'Bearer token-alice'));
});

for (const [name, userRole, options] of [
  ['anonymous', 'anonymous', {}], ['initializing auth', 'PUBLIC', { loading: true }],
  ['missing token', 'PUBLIC', { emptyToken: true }], ['failed account lookup', 'PUBLIC', { authError: 403 }],
  ['unrecognized role', 'UNKNOWN', {}],
]) test(`${name} cannot fetch private data or mutate`, async () => {
  await mount(userRole, options);
  if (options.authError || userRole === 'UNKNOWN') await wait(() => requests.some(r => r.url === '/auth/me'));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.equal(requests.some(r => r.url !== '/auth/me'), false);
  await act(async () => {
    await assert.rejects(state.register.mutateAsync(f.request), /signed-in/);
    await assert.rejects(state.unregister.mutateAsync({ endpoint: f.request.endpoint }), /signed-in/);
    await assert.rejects(state.read.mutateAsync(f.id), /signed-in/);
  });
});

test('callers can defer reads without requesting browser permission or registering a device', async () => {
  await mount('PUBLIC', { enabled: false }); await wait(() => requests.some(r => r.url === '/auth/me'));
  assert.equal(requests.filter(r => r.url !== '/auth/me').length, 0);
  props.enabled = true; await render(); await wait(() => state.list.isSuccess && state.config.isSuccess);
  assert.equal(requests.some(r => ['post', 'delete'].includes(r.method)), false);
});

test('page changes use distinct keys and abort the previous read', async () => {
  await mount('PUBLIC', { delayPage: 1 });
  await wait(() => requests.some(r => r.url === '/notifications'));
  const first = requests.find(r => r.url === '/notifications');
  props.page = 2; await render(); await wait(() => state.list.isSuccess);
  assert.equal(first.signal.aborted, true);
  assert.equal(state.list.data.page, 2);
  assert.deepEqual(requests.filter(r => r.url === '/notifications').map(r => r.params.page), [1, 2]);
});

test('failed mark-read does not invalidate cached lists', async () => {
  await mount(); await wait(() => state.list.isSuccess);
  const laterPage = hooks.notificationKeys.list('alice', { page: 2 }); client.setQueryData(laterPage, f.page);
  const normal = apiClient.defaults.adapter;
  apiClient.defaults.adapter = async config => {
    if (config.url.endsWith('/read')) throw new AxiosError('Not found', 'ERR_BAD_RESPONSE', config, undefined, { status: 404, data: {} });
    return normal(config);
  };
  await act(async () => { await assert.rejects(state.read.mutateAsync(f.id)); });
  assert.equal(client.getQueryState(laterPage).isInvalidated, false);
  assert.equal(state.list.data.items[0].readAt, null);
});

test('a late mark-read response only invalidates the initiating account', async () => {
  await mount(); await wait(() => state.list.isSuccess);
  const alice = hooks.notificationKeys.list('alice', { page: 2 });
  const bob = hooks.notificationKeys.list('bob', { page: 2 });
  client.setQueryData(alice, f.page); client.setQueryData(bob, f.page);
  const normal = apiClient.defaults.adapter; let release;
  apiClient.defaults.adapter = async config => config.url.endsWith('/read')
    ? new Promise(resolve => { release = () => resolve(normal(config)); }) : normal(config);
  let pending;
  await act(async () => { pending = state.read.mutateAsync(f.id); }); await wait(() => !!release);
  auth = { ...auth, user: { access_token: 'token-bob', profile: { sub: 'bob' } } };
  await render(); await wait(() => state.list.isSuccess);
  await act(async () => { release(); await pending; });
  assert.equal(client.getQueryState(alice).isInvalidated, true);
  assert.equal(client.getQueryState(bob).isInvalidated, false);
});
