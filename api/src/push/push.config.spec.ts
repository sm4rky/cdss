import { ConfigService } from '@nestjs/config';
import { pushConfig } from '@/push/push.config';
import {
  notificationUrl,
  validateEndpoint,
  validateSubscriptionKeys,
} from '@/push/push-validation';
import { createECDH, randomBytes } from 'node:crypto';

function vapidKeys() {
  const key = createECDH('prime256v1');
  key.generateKeys();
  return {
    publicKey: key.getPublicKey().toString('base64url'),
    privateKey: key.getPrivateKey().toString('base64url'),
  };
}

describe('Web Push configuration and inputs', () => {
  it('starts disabled without VAPID credentials and never returns a public key from incomplete config', () => {
    expect(pushConfig(new ConfigService()).enabled).toBe(false);
  });

  it('validates the VAPID pair only when enabled', () => {
    const keys = vapidKeys();
    const config = {
      PUSH_ENABLED: 'true',
      VAPID_SUBJECT: 'mailto:admin@example.com',
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
    };
    expect(pushConfig(new ConfigService(config)).enabled).toBe(true);
    expect(() =>
      pushConfig(
        new ConfigService({
          ...config,
          VAPID_PUBLIC_KEY: vapidKeys().publicKey,
        }),
      ),
    ).toThrow('matching');
    expect(() =>
      pushConfig(new ConfigService({ PUSH_ENABLED: 'true' })),
    ).toThrow('VAPID');
    expect(() =>
      pushConfig(new ConfigService({ PUSH_ENABLED: 'yes' })),
    ).toThrow();
    expect(() =>
      pushConfig(new ConfigService({ PUSH_MAX_ATTEMPTS: '0' })),
    ).toThrow();
  });

  it.each([
    'https://fcm.googleapis.com/fcm/send/test',
    'https://web.push.apple.com/test',
    'https://updates.push.services.mozilla.com/wpush/v2/test',
    'https://wns2-test.notify.windows.com/test',
  ])('allows a supported push endpoint %s', (endpoint) => {
    expect(() => validateEndpoint(endpoint)).not.toThrow();
  });

  it.each([
    'http://fcm.googleapis.com/test',
    'https://127.0.0.1/test',
    'https://169.254.169.254/latest/meta-data',
    'https://example.com/test',
    'https://fcm.googleapis.com.evil.example/test',
    'https://fcm.googleapis.com:444/test',
    'https://user:pass@fcm.googleapis.com/test',
    'https://fcm.googleapis.com/test#fragment',
  ])('rejects unsafe or unsupported push endpoint %s', (endpoint) => {
    expect(() => validateEndpoint(endpoint)).toThrow();
  });

  it('checks actual P-256 points, base64url encoding and auth secret length', () => {
    const key = createECDH('prime256v1');
    key.generateKeys();
    const p256dh = key.getPublicKey().toString('base64url');
    const auth = randomBytes(16).toString('base64url');
    expect(() => validateSubscriptionKeys(p256dh, auth)).not.toThrow();
    expect(() =>
      validateSubscriptionKeys(randomBytes(65).toString('base64url'), auth),
    ).toThrow();
    expect(() => validateSubscriptionKeys(p256dh, auth + '=')).toThrow();
    expect(() =>
      validateSubscriptionKeys(p256dh, randomBytes(15).toString('base64url')),
    ).toThrow();
  });

  it('only accepts same-origin application paths', () => {
    expect(notificationUrl('/training/run-id')).toBe('/training/run-id');
    expect(() => notificationUrl('/' + '\u65e5'.repeat(500))).toThrow();
    for (const value of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
    ])
      expect(() => notificationUrl(value)).toThrow();
  });
});
