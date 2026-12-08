import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCognitoLogoutUrl } from '@/lib/cognito-logout.ts';

test('builds Cognito logout with only client_id and an encoded return URL', () => {
  const url = new URL(getCognitoLogoutUrl('https://example.auth.us-east-1.amazoncognito.com', 'client', 'http://127.0.0.1:5173/'));
  assert.equal(url.origin, 'https://example.auth.us-east-1.amazoncognito.com');
  assert.equal(url.pathname, '/logout');
  assert.deepEqual([...url.searchParams], [['client_id', 'client'], ['logout_uri', 'http://127.0.0.1:5173/']]);
});

for (const domain of ['http://example.com', 'https://example.com/path', 'https://user:secret@example.com', 'https://example.com?override=1']) {
  test(`rejects invalid logout domain ${domain}`, () => {
    assert.throws(() => getCognitoLogoutUrl(domain, 'client', 'http://127.0.0.1:5173/'));
  });
}

test('rejects a missing client ID or a non-HTTP return URL', () => {
  assert.throws(() => getCognitoLogoutUrl('https://example.com', '', 'http://127.0.0.1:5173/'));
  assert.throws(() => getCognitoLogoutUrl('https://example.com', 'client', 'javascript:alert(1)'));
});
