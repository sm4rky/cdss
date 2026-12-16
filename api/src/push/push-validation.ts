import { BadRequestException } from '@nestjs/common';
import { ECDH } from 'node:crypto';

const pushHosts = ['fcm.googleapis.com', 'web.push.apple.com'];
const pushDomains = ['push.services.mozilla.com', 'notify.windows.com'];

export function validateEndpoint(value: string): void {
  try {
    const url = new URL(value);
    const trusted =
      pushHosts.includes(url.hostname) ||
      pushDomains.some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      );
    if (
      value.length > 2048 ||
      value !== url.href ||
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      value.includes('#') ||
      !trusted
    )
      throw new Error();
  } catch {
    throw new BadRequestException(
      'A supported HTTPS Web Push endpoint is required.',
    );
  }
}

export function base64Key(value: string, bytes: number): Buffer {
  const buffer = Buffer.from(value, 'base64url');
  if (
    !/^[A-Za-z0-9_-]+$/.test(value) ||
    buffer.length !== bytes ||
    buffer.toString('base64url') !== value
  )
    throw new Error('Invalid key encoding.');
  return buffer;
}

export function publicKey(value: string): Buffer {
  const key = base64Key(value, 65);
  if (key[0] !== 4) throw new Error('Uncompressed P-256 key required.');
  ECDH.convertKey(key, 'prime256v1');
  return key;
}

export function validateSubscriptionKeys(p256dh: string, auth: string): void {
  try {
    publicKey(p256dh);
    base64Key(auth, 16);
  } catch {
    throw new BadRequestException('Invalid Web Push subscription keys.');
  }
}

export function notificationUrl(value: string): string {
  const base = 'https://cdss.invalid';
  try {
    const url = new URL(value, base);
    if (
      !value.startsWith('/') ||
      value.startsWith('//') ||
      value.length > 1000 ||
      url.origin !== base
    )
      throw new Error();
    const path = url.pathname + url.search + url.hash;
    if (path.length > 1000) throw new Error();
    return path;
  } catch {
    throw new BadRequestException(
      'Notification URL must be a local application path.',
    );
  }
}
