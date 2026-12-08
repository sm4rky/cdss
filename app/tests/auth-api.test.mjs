import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError } from 'axios';
import { apiClient } from '@/api/api-client.ts';
import { getOrEnsureCurrentUser } from '@/api/auth.api.ts';

const user = { id: 'b47cb33a-d888-4aa0-a34a-f452ef990e48', name: 'User', role: 'PUBLIC' };
const originalAdapter = apiClient.defaults.adapter;
let replies;
let requests;

beforeEach(() => {
  replies = [];
  requests = [];
  // Replace only HTTP transport; exercise actual endpoint logic, headers and response schema.
  apiClient.defaults.adapter = async (config) => {
    requests.push(config);
    const reply = replies.shift();
    assert.ok(reply, 'Unexpected additional API request');
    const response = { data: reply.body, status: reply.status, statusText: '', headers: {}, config };
    if (reply.status >= 400) throw new AxiosError('API failure', AxiosError.ERR_BAD_RESPONSE, config, undefined, response);
    return response;
  };
});
afterEach(() => { apiClient.defaults.adapter = originalAdapter; });

test('existing user only requires GET me', async () => {
  replies.push({ status: 200, body: user });
  assert.deepEqual(await getOrEnsureCurrentUser('synthetic-token'), user);
  assert.deepEqual(requests.map((r) => [r.method, r.url]), [['get', '/auth/me']]);
  assert.equal(requests[0].headers.get('Authorization'), 'Bearer synthetic-token');
});

test('404 falls back to POST ensure without depending on the English error message', async () => {
  replies.push({ status: 404, body: { message: 'Any server wording' } }, { status: 200, body: user });
  assert.deepEqual(await getOrEnsureCurrentUser('synthetic-token'), user);
  assert.deepEqual(requests.map((r) => [r.method, r.url]), [['get', '/auth/me'], ['post', '/auth/ensure']]);
  assert.equal(requests[1].headers.get('Authorization'), 'Bearer synthetic-token');
});

for (const status of [401, 403, 503]) {
  test(`${status} is passed back without creating a user or retrying`, async () => {
    replies.push({ status, body: {} });
    await assert.rejects(getOrEnsureCurrentUser('synthetic-token'), (error) => error.response?.status === status);
    assert.equal(requests.length, 1);
  });
}

test('an ensure failure is returned without a repeated POST', async () => {
  replies.push({ status: 404, body: {} }, { status: 503, body: {} });
  await assert.rejects(getOrEnsureCurrentUser('synthetic-token'), (error) => error.response?.status === 503);
  assert.equal(requests.length, 2);
});

test('an invalid successful response fails schema validation without an ensure call', async () => {
  replies.push({ status: 200, body: { ...user, role: 'ADMIN' } });
  await assert.rejects(getOrEnsureCurrentUser('synthetic-token'));
  assert.equal(requests.length, 1);
});

test('cancellation prevents network requests', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(getOrEnsureCurrentUser('synthetic-token', controller.signal), (error) => error.code === 'ERR_CANCELED');
  assert.equal(requests.length, 0);
});
