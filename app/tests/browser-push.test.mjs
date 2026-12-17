import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as f from './notification-fixtures.mjs';
const dom = new JSDOM('', { url: 'https://cdss.test/' });
globalThis.window = dom.window;
Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
window.PushManager = class {};
window.Notification = { permission: 'granted' };
const push = await import('@/lib/browser-push.ts');
let current, unsubscribed;
const registration = { active: {}, pushManager: { getSubscription: async () => current } };
Object.defineProperty(window.navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
beforeEach(() => {
  window.localStorage.clear(); unsubscribed = 0;
  current = { endpoint: f.request.endpoint, unsubscribe: async () => { unsubscribed++; current = null; return true; } };
  push.rememberPushOwner('alice');
});
test('converts the VAPID public key to the browser ArrayBuffer format', () => {
  assert.deepEqual(Buffer.from(push.applicationServerKey(f.config.publicKey)), Buffer.from(f.config.publicKey, 'base64url'));
});
test('removes backend registration and native subscription, clearing local ownership', async () => {
  let body;
  await push.removeDevicePush(async value => { body = value; });
  assert.deepEqual(body, { endpoint: f.request.endpoint });
  assert.equal(unsubscribed, 1); assert.equal(await push.browserSubscription(), null); assert.equal(push.pushOwner(), null);
});
test('native unsubscribe still runs if the backend fails; failures do not leave notifications active', async () => {
  await assert.rejects(push.removeDevicePush(async () => { throw new Error('offline'); }), /offline/);
  assert.equal(current, null); assert.equal(push.pushOwner(), null);
});
test('if both cleanup operations fail, registration remains owned and the failure is exposed', async () => {
  current.unsubscribe = async () => { throw new Error('Browser failed'); };
  await assert.rejects(push.removeDevicePush(async () => { throw new Error('API failed'); }), /API failed/);
  assert.equal(push.pushOwner(), 'alice'); assert.ok(current);
});
test('sign-out cleanup waits for an in-flight registration before unregistering its endpoint', async () => {
  let finish; const calls = [];
  const registering = push.pushOperation(async () => {
    calls.push('register'); await new Promise(resolve => { finish = resolve; }); calls.push('registered');
  });
  const removal = push.removeDevicePush(async () => { calls.push('unregister'); });
  while (!finish) await new Promise(resolve => setTimeout(resolve, 1));
  assert.deepEqual(calls, ['register']); finish(); await registering; await removal;
  assert.deepEqual(calls, ['register', 'registered', 'unregister']); assert.equal(current, null);
});
test('account changes remove foreign or unowned subscriptions but keep the current account’s subscription', async () => {
  await push.clearForeignPush('alice'); assert.equal(unsubscribed, 0);
  await push.clearForeignPush('bob'); assert.equal(unsubscribed, 1); assert.equal(push.pushOwner(), null);
});
test('browsers with a service worker but without PushManager can still sign out', async () => {
  const manager = registration.pushManager; registration.pushManager = undefined;
  try { await push.removeDevicePush(async () => { assert.fail('No device to unregister'); }); }
  finally { registration.pushManager = manager; }
});
test('notification destinations reject external origins and encoded scheme tricks', () => {
  assert.equal(push.notificationPath({ url: '/training/run?tab=report' }), '/training/run?tab=report');
  for (const url of ['https://evil.test/', '//evil.test/', '/\\evil.test/', 'javascript:alert(1)'])
    assert.equal(push.notificationPath({ url }), null);
  assert.equal(push.notificationPath(null), null);
});
