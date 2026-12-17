import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError } from 'axios';
import { apiClient } from '@/api/api-client.ts';
import * as push from '@/api/push.api.ts';
import * as inbox from '@/api/notifications.api.ts';
import * as p from '@/schemas/push.schema.ts';
import * as n from '@/schemas/notifications.schema.ts';
import * as f from './notification-fixtures.mjs';

const original = apiClient.defaults.adapter;
afterEach(() => { apiClient.defaults.adapter = original; });
const endpoint = { endpoint: f.request.endpoint };
const operations = [
  ['config', (t, s) => push.getPushConfig(t, s), 'get', '/push/config', undefined, f.config, 200],
  ['register', (t, s) => push.registerPushSubscription(t, f.request, s), 'post', '/push/subscriptions', f.request, f.registered, 200],
  ['unregister', (t, s) => push.unregisterPushSubscription(t, endpoint, s), 'delete', '/push/subscriptions', endpoint, undefined, 204],
  ['list', (t, s) => inbox.getNotifications(t, {}, s), 'get', '/notifications', undefined, f.page, 200],
  ['read', (t, s) => inbox.markNotificationRead(t, f.id, s), 'post', `/notifications/${f.id}/read`, {}, f.read, 200],
];
for (const [name, invoke, method, path, body, data, status] of operations) {
  test(`${name} sends its authenticated operation, parses the real backend shape and forwards AbortSignal`, async () => {
    let request;
    apiClient.defaults.adapter = async config => {
      request = config; return { config, data, status, statusText: '', headers: {} };
    };
    const controller = new AbortController();
    assert.deepEqual(await invoke('access-token', controller.signal), data);
    assert.equal(request.baseURL, '/api/v1'); assert.equal(request.url, path); assert.equal(request.method, method);
    assert.equal(request.headers.get('Authorization'), 'Bearer access-token');
    assert.equal(request.signal, controller.signal);
    assert.deepEqual(request.data === undefined ? undefined : JSON.parse(request.data), body);
    if (name === 'list') assert.deepEqual(request.params, { page: 1, pageSize: 10 });
  });
}

test('all operations reject empty tokens before transport', async () => {
  apiClient.defaults.adapter = () => { assert.fail('Unexpected HTTP request'); };
  for (const [, invoke] of operations) await assert.rejects(invoke('  '), /access token/);
});

test('invalid request bodies, notification IDs and query parameters never reach HTTP', async () => {
  apiClient.defaults.adapter = () => { assert.fail('Unexpected HTTP request'); };
  for (const body of [
    { ...f.request, endpoint: 'not-a-url' }, { ...f.request, endpoint: 'http://example.com' },
    { ...f.request, keys: { ...f.request.keys, auth: 'bad' } }, { ...f.request, userId: f.userId },
  ]) await assert.rejects(push.registerPushSubscription('token', body), { name: 'ZodError' });
  await assert.rejects(inbox.markNotificationRead('token', 'invalid'), { name: 'ZodError' });
  for (const query of [{ page: 0 }, { pageSize: 101 }, { sortBy: 'createdAt' }, { userId: f.userId }])
    await assert.rejects(inbox.getNotifications('token', query), { name: 'ZodError' });
});

test('schemas preserve disabled config, nullable and arbitrary JSON data, readAt and empty pagination', () => {
  assert.deepEqual(p.pushConfigSchema.parse({ enabled: false, publicKey: null }), { enabled: false, publicKey: null });
  assert.equal(p.pushConfigSchema.safeParse({ enabled: true, publicKey: null }).success, false);
  assert.equal(p.pushConfigSchema.safeParse({ enabled: false, publicKey: f.config.publicKey }).success, false);
  for (const data of [null, { url: '/calculators', extra: [1, true] }, ['legacy'], 'legacy'])
    assert.deepEqual(n.notificationSchema.parse({ ...f.notification, data }).data, data);
  assert.equal(n.notificationSchema.parse(f.read).readAt, f.timestamp);
  assert.equal(n.readNotificationSchema.safeParse(f.notification).success, false);
  assert.equal(n.notificationSchema.safeParse({ ...f.notification, readAt: 'bad' }).success, false);
  assert.equal(n.notificationSchema.safeParse({ ...f.notification, readAt: undefined }).success, false);
  assert.equal(n.notificationSchema.safeParse({ ...f.notification, data: undefined }).success, false);
  assert.equal(n.notificationsPageSchema.safeParse([]).success, false);
  assert.deepEqual(n.notificationsPageSchema.parse({ items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 }).items, []);
});

test('list forwards only validated pagination values', async () => {
  let params;
  apiClient.defaults.adapter = async config => { params = config.params; return { config, data: { ...f.page, page: 3, pageSize: 25 }, status: 200, statusText: '', headers: {} }; };
  await inbox.getNotifications('token', { page: 3, pageSize: 25 });
  assert.deepEqual(params, { page: 3, pageSize: 25 });
});

test('malformed responses fail validation and HTTP errors pass through unchanged', async () => {
  apiClient.defaults.adapter = async config => ({ config, data: {}, status: 200, statusText: '', headers: {} });
  for (const name of ['config', 'register', 'list', 'read']) {
    const [, invoke] = operations.find(op => op[0] === name);
    await assert.rejects(invoke('token'), { name: 'ZodError' });
  }
  for (const status of [401, 403, 404, 409, 503]) {
    const error = new AxiosError('Request failed', 'ERR_BAD_RESPONSE', {}, undefined, { status, data: { message: 'Backend error' } });
    apiClient.defaults.adapter = async () => { throw error; };
    for (const [, invoke] of operations) await assert.rejects(invoke('token'), value => value === error);
  }
});
