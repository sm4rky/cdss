import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
function worker(windows = []) {
  const handlers = {}, shown = [], opened = [], posted = [];
  const self = { location: { origin: 'https://cdss.test' },
    addEventListener: (type, handler) => { handlers[type] = handler; },
    registration: { showNotification: async (...args) => { shown.push(args); } },
    clients: { matchAll: async () => windows, openWindow: async url => { opened.push(url); } },
  };
  vm.runInNewContext(readFileSync(new URL('../public/push-events.js', import.meta.url), 'utf8'), { self, URL });
  async function dispatch(type, data) {
    let done; handlers[type]({ ...data, waitUntil: value => { done = value; } }); await done;
  }
  return { shown, opened, posted, dispatch };
}
test('push shows a visible notification with a stable tag and refreshes open inboxes', async () => {
  const posted = [];
  const w = worker([{ postMessage: data => posted.push(data) }]);
  await w.dispatch('push', { data: { json: () => ({ notificationId: 'id', title: 'Training completed', body: 'Your results are ready.', url: '/training/run' }) } });
  assert.equal(w.shown[0][0], 'Training completed');
  assert.equal(w.shown[0][1].tag, 'id'); assert.equal(w.shown[0][1].data.url, 'https://cdss.test/training/run');
  assert.equal(posted[0].type, 'notification-received');
});
test('malformed push payloads still display a fallback notification', async () => {
  const w = worker(); await w.dispatch('push', { data: { json: () => { throw new Error('Bad JSON'); } } });
  assert.equal(w.shown[0][0], 'CDSS'); assert.equal(w.shown[0][1].data.url, 'https://cdss.test/');
});
test('click focuses and navigates the existing app window', async () => {
  const calls = []; const w = worker([{ url: 'https://cdss.test/calculators', navigate: async url => calls.push(url), focus: async () => calls.push('focus') }]);
  await w.dispatch('notificationclick', { notification: { close: () => calls.push('close'), data: { url: '/training/run' } } });
  assert.deepEqual(calls, ['close', 'https://cdss.test/training/run', 'focus']); assert.equal(w.opened.length, 0);
});
test('click opens the app when closed and rejects external destinations', async () => {
  const w = worker(); await w.dispatch('notificationclick', { notification: { close() {}, data: { url: 'https://evil.test/' } } });
  assert.deepEqual(w.opened, ['https://cdss.test/']);
});
