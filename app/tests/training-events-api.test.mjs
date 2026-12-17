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
const { streamTrainingEvents, TrainingEventsError } =
  await import('@/api/training-events.api.ts');
const { apiClient } = await import('@/api/api-client.ts');
const originalFetch = globalThis.fetch,
  originalTimer = window.setTimeout,
  originalBase = apiClient.defaults.baseURL;
const controllers = [];
const wait = async (check) => {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.ok(check(), 'SSE did not settle');
};
function response(signal) {
  let writer;
  const body = new ReadableStream({
    start(controller) {
      writer = controller;
    },
  });
  signal.addEventListener(
    'abort',
    () => {
      try {
        writer.error(new DOMException('Aborted', 'AbortError'));
      } catch {}
    },
    { once: true },
  );
  return {
    response: new Response(body, {
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
    }),
    send: (text) => writer.enqueue(new TextEncoder().encode(text)),
    close: () => writer.close(),
  };
}
function start(handlers = {}) {
  const controller = new AbortController();
  controllers.push(controller);
  return {
    controller,
    promise: streamTrainingEvents(
      'token',
      { onReady: () => {}, onStatusChanged: () => {}, ...handlers },
      controller.signal,
    ),
  };
}
afterEach(() => {
  for (const c of controllers.splice(0)) c.abort();
  globalThis.fetch = originalFetch;
  window.setTimeout = originalTimer;
  apiClient.defaults.baseURL = originalBase;
});
after(() => dom.window.close());
test('uses shared base URL, Bearer headers, abort signal and the real wire format without leaking credentials', async () => {
  let stream, request;
  const events = [];
  let ready = 0;
  apiClient.defaults.baseURL = 'https://api.cdssplatform.com/api/v1';
  globalThis.fetch = async (url, init) => {
    request = { url, init };
    stream = response(init.signal);
    return stream.response;
  };
  const session = start({
    onReady: () => ready++,
    onStatusChanged: (event) => events.push(event),
  });
  await wait(() => stream);
  stream.send('event: ready\r\ndata: {}\r\n\r\nevent: heartbeat\ndata: {}\n\n');
  const event = `event: training-run.status-changed\ndata: ${JSON.stringify({ trainingRunId: f.id, status: 'SUCCEEDED' })}\n\n`;
  stream.send(event.slice(0, 25));
  stream.send(event.slice(25));
  await wait(() => events.length === 1);
  assert.equal(ready, 1);
  assert.deepEqual(events, [{ trainingRunId: f.id, status: 'SUCCEEDED' }]);
  assert.equal(request.url, 'https://api.cdssplatform.com/api/v1/training-runs/events');
  assert.ok(!request.url.includes('token'));
  assert.equal(request.init.headers.Authorization, 'Bearer token');
  assert.equal(request.init.credentials, 'omit');
  assert.equal(request.init.redirect, 'error');
  session.controller.abort();
  await session.promise;
  assert.equal(request.init.signal.aborted, true);
});
test('ignores heartbeat, unknown events, malformed JSON, invalid IDs and unknown statuses', async () => {
  let stream;
  const events = [];
  globalThis.fetch = async (_url, init) => {
    stream = response(init.signal);
    return stream.response;
  };
  const session = start({ onStatusChanged: (event) => events.push(event) });
  await wait(() => stream);
  for (const [name, data] of [
    ['heartbeat', '{}'],
    ['other', '{}'],
    ['training-run.status-changed', '{bad'],
    [
      'training-run.status-changed',
      JSON.stringify({ trainingRunId: 'bad', status: 'RUNNING' }),
    ],
    [
      'training-run.status-changed',
      JSON.stringify({ trainingRunId: f.id, status: 'DONE' }),
    ],
  ])
    stream.send(`event: ${name}\ndata: ${data}\n\n`);
  for (const status of [
    'QUEUED',
    'RUNNING',
    'SUCCEEDED',
    'FAILED',
    'CANCELLED',
  ])
    stream.send(
      `event: training-run.status-changed\ndata: ${JSON.stringify({ trainingRunId: f.id, status })}\n\n`,
    );
  await wait(() => events.length === 5);
  session.controller.abort();
  await session.promise;
  assert.deepEqual(
    events.map((e) => e.status),
    ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'],
  );
});
for (const status of [400, 401, 403, 404])
  test(`HTTP ${status} stops transport retry`, async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return new Response('{}', {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    await assert.rejects(
      start().promise,
      (error) =>
        error instanceof TrainingEventsError && error.status === status,
    );
    assert.equal(calls, 1);
  });
test('rejects non-stream success responses instead of retrying an HTML page', async () => {
  globalThis.fetch = async () =>
    new Response('<html/>', { headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(
    start().promise,
    (error) => error instanceof TrainingEventsError && error.status === 200,
  );
});
test('network/5xx/429 failures reconnect with backoff, and a clean EOF also reconnects', async () => {
  let calls = 0,
    stream,
    ready = 0;
  const delays = [];
  window.setTimeout = (callback, ms) => {
    delays.push(ms);
    return originalTimer.call(window, callback, 1);
  };
  globalThis.fetch = async (_url, init) => {
    calls++;
    if (calls === 1) throw new TypeError('Offline');
    if (calls === 2) return new Response('', { status: 503 });
    if (calls === 3) return new Response('', { status: 429 });
    stream = response(init.signal);
    return stream.response;
  };
  const session = start({ onReady: () => ready++ });
  await wait(() => calls === 4);
  stream.send('event: ready\ndata: {}\n\n');
  await wait(() => ready === 1);
  stream.close();
  await wait(() => calls === 5);
  stream.send('event: ready\ndata: {}\n\n');
  await wait(() => ready === 2);
  assert.deepEqual(delays, [1000, 2000, 4000, 1000]);
  session.controller.abort();
  await session.promise;
});
test('visibility changes suspend and restore the single stream', async () => {
  let calls = 0;
  const signals = [];
  Object.defineProperty(document, 'hidden', {
    value: false,
    configurable: true,
  });
  globalThis.fetch = async (_url, init) => {
    calls++;
    signals.push(init.signal);
    return response(init.signal).response;
  };
  const session = start();
  await wait(() => calls === 1);
  Object.defineProperty(document, 'hidden', {
    value: true,
    configurable: true,
  });
  document.dispatchEvent(new dom.window.Event('visibilitychange'));
  assert.equal(signals[0].aborted, true);
  Object.defineProperty(document, 'hidden', {
    value: false,
    configurable: true,
  });
  document.dispatchEvent(new dom.window.Event('visibilitychange'));
  await wait(() => calls === 2);
  session.controller.abort();
  await session.promise;
  assert.equal(signals[1].aborted, true);
});
test('an already aborted subscription never starts a request', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error('Unexpected');
  };
  const controller = new AbortController();
  controller.abort();
  await streamTrainingEvents(
    'token',
    { onReady() {}, onStatusChanged() {} },
    controller.signal,
  );
  assert.equal(calls, 0);
});
