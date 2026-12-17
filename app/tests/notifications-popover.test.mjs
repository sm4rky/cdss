import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { AxiosError } from 'axios';
import * as f from './notification-fixtures.mjs';
const dom = new JSDOM('<html><body></body></html>', {
  url: 'https://cdss.test/',
  pretendToBeVisual: true,
});
for (const key of [
  'window',
  'document',
  'HTMLElement',
  'Element',
  'Node',
  'ShadowRoot',
  'getComputedStyle',
])
  globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: window.navigator,
});
Object.defineProperty(window, 'isSecureContext', {
  configurable: true,
  value: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
window.matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
});
window.PushManager = class {};
const { createElement: h, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query');
const { AuthContext } = await import('react-oidc-context');
const { createMemoryRouter, RouterProvider } = await import('react-router-dom');
const { NotificationsPopover } =
  await import('@/components/notifications/notifications-popover.tsx');
const { apiClient } = await import('@/api/api-client.ts');
const browser = await import('@/lib/browser-push.ts');
const original = apiClient.defaults.adapter;
let root,
  client,
  container,
  router,
  calls,
  records,
  active,
  permissionCalls,
  subscribed,
  removed,
  options,
  releaseRead,
  releasePage;
const registration = {
  active: {},
  pushManager: {
    getSubscription: async () => active,
    subscribe: async (value) => {
      subscribed++;
      active = makeSubscription(value.applicationServerKey.buffer);
      return active;
    },
  },
};
Object.defineProperty(window.navigator, 'serviceWorker', {
  configurable: true,
  value: { getRegistration: async () => registration },
});
function makeSubscription(
  key = browser.applicationServerKey(f.config.publicKey).buffer,
) {
  return {
    endpoint: f.request.endpoint,
    options: { applicationServerKey: key },
    toJSON: () => f.request,
    unsubscribe: async () => {
      removed++;
      active = null;
      return true;
    },
  };
}
async function wait(check) {
  for (let i = 0; i < 180; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  assert.ok(check(), document.body.textContent);
}
async function click(label) {
  const button = [...document.querySelectorAll('button')].find(
    (b) =>
      b.textContent.trim() === label || b.getAttribute('aria-label') === label,
  );
  assert.ok(button, label);
  await act(async () => button.click());
}
function rows() {
  return [
    ...document.querySelectorAll('[aria-label="Notification list"] ul button'),
  ];
}
async function mount(override = {}) {
  calls = [];
  active = null;
  permissionCalls = 0;
  subscribed = 0;
  removed = 0;
  releaseRead = undefined;
  releasePage = undefined;
  options = { ...override };
  window.localStorage.clear();
  browser.rememberPushOwner(null);
  window.Notification = {
    permission: 'default',
    requestPermission: async () => {
      permissionCalls++;
      window.Notification.permission = options.deny ? 'denied' : 'granted';
      return window.Notification.permission;
    },
  };
  if (options.registered) {
    active = makeSubscription();
    browser.rememberPushOwner('alice');
    window.Notification.permission = 'granted';
  }
  records = Array.from({ length: 12 }, (_, i) => ({
    ...f.notification,
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    title:
      i === 0
        ? 'Training completed'
        : i === 1
          ? 'Training failed'
          : `Training update ${i + 1}`,
    data: null,
    readAt: i === 1 ? f.timestamp : null,
  }));
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  apiClient.defaults.adapter = async (config) => {
    calls.push(config);
    let data,
      status = 200;
    if (config.url === '/auth/me')
      data = { id: f.userId, name: 'Clinician', role: 'CLINICIAN' };
    else if (config.url === '/push/config')
      data = options.disabled ? { enabled: false, publicKey: null } : f.config;
    else if (config.url === '/push/subscriptions') {
      if (options.registerError && config.method === 'post')
        throw new AxiosError('Failed', 'ERR_BAD_RESPONSE', config, undefined, {
          status: 503,
          data: { message: 'Push is unavailable.' },
        });
      data = config.method === 'delete' ? undefined : f.registered;
      status = config.method === 'delete' ? 204 : 200;
    } else if (config.url === '/notifications') {
      if (options.listError || (config.params.page === 2 && options.moreError))
        throw new AxiosError('Failed', 'ERR_BAD_RESPONSE', config, undefined, {
          status: 503,
          data: {},
        });
      if (options.delayPage === config.params.page)
        await new Promise((resolve) => {
          releasePage = resolve;
        });
      data = {
        items: records.slice(
          (config.params.page - 1) * 10,
          config.params.page * 10,
        ),
        total: 12,
        page: config.params.page,
        pageSize: 10,
        totalPages: 2,
      };
    } else if (config.url.endsWith('/read')) {
      if (options.delayRead)
        await new Promise((resolve) => {
          releaseRead = resolve;
        });
      if (options.readError)
        throw new AxiosError('Failed', 'ERR_BAD_RESPONSE', config, undefined, {
          status: 500,
          data: { message: 'Could not mark this notification read.' },
        });
      const id = config.url.split('/')[2];
      records = records.map((n) =>
        n.id === id ? { ...n, readAt: f.timestamp } : n,
      );
      data = records.find((n) => n.id === id);
    } else assert.fail(config.url);
    return { config, data, status, statusText: '', headers: {} };
  };
  router = createMemoryRouter(
    [{ path: '*', element: h(NotificationsPopover) }],
    { initialEntries: ['/training'] },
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
            isAuthenticated: true,
            isLoading: false,
            user: { access_token: 'token', profile: { sub: 'alice' } },
          },
        },
        h(QueryClientProvider, { client }, h(RouterProvider, { router })),
      ),
    ),
  );
}
afterEach(async () => {
  await act(async () => {
    root?.unmount();
    client?.clear();
  });
  container?.remove();
  apiClient.defaults.adapter = original;
});

test('bell opens a compact popover with skeletons, the shared switch, unread/read styling and scroll pagination', async () => {
  await mount({ delayPage: 1 });
  assert.equal(
    calls.some((c) => c.url === '/notifications'),
    false,
  );
  await click('Notifications');
  await wait(() => !!releasePage);
  assert.ok(document.querySelector('[aria-label="Loading notifications"]'));
  options.delayPage = undefined;
  await act(async () => releasePage());
  await wait(() => rows().length === 10);
  assert.ok(document.querySelector('[role="switch"]'));
  assert.ok(rows()[0].className.includes('bg-background'));
  assert.ok(rows()[1].className.includes('bg-muted/50'));
  const viewport = document.querySelector('[aria-label="Notification list"]');
  await act(async () =>
    viewport.dispatchEvent(new window.Event('scroll', { bubbles: true })),
  );
  await wait(() => rows().length === 12);
  assert.deepEqual(
    calls.filter((c) => c.url === '/notifications').map((c) => c.params.page),
    [1, 2],
  );
});
test('click marks a row immediately and restores its background if mark-read fails', async () => {
  await mount({ delayRead: true, readError: true });
  await click('Notifications');
  await wait(() => rows().length === 10);
  await act(async () => rows()[0].click());
  await wait(() => !!releaseRead);
  assert.ok(rows()[0].className.includes('bg-muted/50'));
  await act(async () => releaseRead());
  await wait(() =>
    document.body.textContent.includes(
      'Could not mark this notification read.',
    ),
  );
  assert.ok(rows()[0].className.includes('bg-background'));
});
test('the switch asks permission only from the user action, registers once and unregisters on off', async () => {
  await mount();
  await click('Notifications');
  await wait(() => !document.querySelector('[role="switch"]').disabled);
  assert.equal(permissionCalls, 0);
  await act(async () => document.querySelector('[role="switch"]').click());
  await wait(
    () =>
      document.querySelector('[role="switch"]').getAttribute('aria-checked') ===
      'true',
  );
  assert.equal(permissionCalls, 1);
  assert.equal(subscribed, 1);
  assert.equal(
    calls.filter((c) => c.url === '/push/subscriptions' && c.method === 'post')
      .length,
    1,
  );
  await act(async () => document.querySelector('[role="switch"]').click());
  await wait(
    () =>
      document.querySelector('[role="switch"]').getAttribute('aria-checked') ===
      'false',
  );
  assert.equal(removed, 1);
  assert.equal(
    calls.filter(
      (c) => c.url === '/push/subscriptions' && c.method === 'delete',
    ).length,
    1,
  );
});
test('failed registration never leaves an enabled device', async () => {
  await mount({ registerError: true });
  await click('Notifications');
  await wait(() => !document.querySelector('[role="switch"]').disabled);
  await act(async () => document.querySelector('[role="switch"]').click());
  await wait(() => removed === 1 && !document.querySelector('[role="switch"]').disabled);
  assert.equal(active, null);
  assert.equal(browser.pushOwner(), null);
  assert.equal(
    document.querySelector('[role="switch"]').getAttribute('aria-checked'),
    'false',
  );
});

test('permission denial does not create a subscription or call the registration API', async () => {
  await mount({ deny: true });
  await click('Notifications');
  await wait(() => !document.querySelector('[role="switch"]').disabled);
  await act(async () => document.querySelector('[role="switch"]').click());
  await wait(() => permissionCalls === 1 && !document.querySelector('[role="switch"]').disabled);
  assert.equal(subscribed, 0);
  assert.equal(calls.filter((c) => c.url === '/push/subscriptions').length, 0);
  assert.equal(
    document.querySelector('[role="switch"]').getAttribute('aria-checked'),
    'false',
  );
});
test('a registered device can still be disabled when the backend pauses new push registrations', async () => {
  await mount({ registered: true, disabled: true });
  await click('Notifications');
  await wait(() => !document.querySelector('[role="switch"]').disabled);
  assert.equal(
    document.querySelector('[role="switch"]').getAttribute('aria-checked'),
    'true',
  );
  await act(async () => document.querySelector('[role="switch"]').click());
  await wait(() => active === null);
  assert.equal(calls.filter((c) => c.method === 'delete').length, 1);
});
test('failed page loads preserve existing items and can be retried', async () => {
  await mount({ moreError: true });
  await click('Notifications');
  await wait(() => rows().length === 10);
  await click('Load more');
  await wait(() =>
    document.body.textContent.includes('Could not load more notifications.'),
  );
  assert.equal(rows().length, 10);
  options.moreError = false;
  await click('Try again');
  await wait(() => rows().length === 12);
});
