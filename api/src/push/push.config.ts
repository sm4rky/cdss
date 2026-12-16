import type { ConfigService } from '@nestjs/config';
import { createECDH } from 'node:crypto';
import { base64Key, publicKey } from '@/push/push-validation';

export function pushConfig(config: ConfigService) {
  const flag = config.get<string>('PUSH_ENABLED', 'false');
  if (!['true', 'false'].includes(flag))
    throw new Error('PUSH_ENABLED must be true or false.');
  const enabled = flag === 'true';
  function integer(name: string, fallback: number, min: number, max: number) {
    const raw = config.get<string>(name, String(fallback));
    const number = Number(raw);
    if (
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(number) ||
      number < min ||
      number > max
    )
      throw new Error(`Invalid ${name}.`);
    return number;
  }
  const settings = {
    enabled,
    pollMs: integer('PUSH_DISPATCH_POLL_MS', 5000, 1000, 60000),
    maxAttempts: integer('PUSH_MAX_ATTEMPTS', 3, 1, 10),
    vapid: {
      subject: config.get<string>('VAPID_SUBJECT', '').trim(),
      publicKey: config.get<string>('VAPID_PUBLIC_KEY', '').trim(),
      privateKey: config.get<string>('VAPID_PRIVATE_KEY', '').trim(),
    },
  };
  if (enabled) {
    try {
      const key = createECDH('prime256v1');
      key.setPrivateKey(base64Key(settings.vapid.privateKey, 32));
      if (!key.getPublicKey().equals(publicKey(settings.vapid.publicKey)))
        throw new Error();
      const subject = new URL(settings.vapid.subject);
      if (
        !['mailto:', 'https:'].includes(subject.protocol) ||
        !subject.pathname ||
        (subject.protocol === 'mailto:' && !subject.pathname.includes('@')) ||
        (subject.protocol === 'https:' &&
          (!subject.hostname || subject.username || subject.password))
      )
        throw new Error();
    } catch {
      throw new Error(
        'Valid VAPID_SUBJECT and matching VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY are required when PUSH_ENABLED=true.',
      );
    }
  }
  return settings;
}
