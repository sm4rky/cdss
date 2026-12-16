import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import type { SendResult } from 'web-push';
import { PushTransport } from '@/push/push-transport';

const send = jest.fn<() => Promise<SendResult>>();
jest.unstable_mockModule('web-push', () => ({ sendNotification: send }));

function keyPair() {
  const key = createECDH('prime256v1');
  key.generateKeys();
  return {
    publicKey: key.getPublicKey().toString('base64url'),
    privateKey: key.getPrivateKey().toString('base64url'),
  };
}
const vapid = keyPair();
const browser = keyPair();
const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/test',
  p256dh: browser.publicKey,
  auth: randomBytes(16).toString('base64url'),
};
const message = {
  notificationId: randomUUID(),
  title: 'CDSS',
  body: 'An update is available.',
  url: '/calculators',
};
function transport(enabled = true) {
  return new PushTransport(
    new ConfigService({
      PUSH_ENABLED: String(enabled),
      VAPID_SUBJECT: 'mailto:admin@example.com',
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
    }),
  );
}

describe('Web Push transport adapter', () => {
  beforeEach(() =>
    send
      .mockReset()
      .mockResolvedValue({ statusCode: 201, headers: {}, body: '' }),
  );

  it('loads the ESM provider and passes encrypted Web Push options without global VAPID state', async () => {
    await transport().send(subscription, message);
    expect(send).toHaveBeenCalledWith(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      JSON.stringify(message),
      {
        vapidDetails: { subject: 'mailto:admin@example.com', ...vapid },
        contentEncoding: 'aes128gcm',
        TTL: 86400,
        urgency: 'normal',
        timeout: 10000,
      },
    );
  });

  it('does not send when disabled', async () => {
    await expect(transport(false).send(subscription, message)).rejects.toThrow(
      'disabled',
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('revalidates legacy subscriptions before network access', async () => {
    await expect(
      transport().send(
        { ...subscription, endpoint: 'https://127.0.0.1/private' },
        message,
      ),
    ).rejects.toThrow('endpoint');
    await expect(
      transport().send({ ...subscription, auth: 'invalid' }, message),
    ).rejects.toThrow('keys');
    expect(send).not.toHaveBeenCalled();
  });
});
