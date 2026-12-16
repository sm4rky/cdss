import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pushConfig } from '@/push/push.config';
import {
  validateEndpoint,
  validateSubscriptionKeys,
} from '@/push/push-validation';

export type PushMessage = {
  notificationId: string;
  title: string;
  body: string;
  url: string;
};

@Injectable()
export class PushTransport {
  readonly settings;
  constructor(config: ConfigService) {
    this.settings = pushConfig(config);
  }

  async send(
    subscription: { endpoint: string; p256dh: string; auth: string },
    message: PushMessage,
  ) {
    if (!this.settings.enabled)
      throw new ServiceUnavailableException('Push notifications are disabled.');
    validateEndpoint(subscription.endpoint);
    validateSubscriptionKeys(subscription.p256dh, subscription.auth);
    const webpush = await import('web-push');
    return webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      JSON.stringify(message),
      {
        vapidDetails: this.settings.vapid,
        contentEncoding: 'aes128gcm',
        TTL: 86400,
        urgency: 'normal',
        timeout: 10000,
      },
    );
  }
}
