import { ConfigService } from '@nestjs/config';

export function trainingConfig(config: ConfigService) {
  const integer = (key: string, fallback: number, min: number, max: number) => {
    const value = Number(config.get<string>(key, String(fallback)));
    if (!Number.isInteger(value) || value < min || value > max)
      throw new Error(`Invalid ${key}.`);
    return value;
  };
  return {
    enabled: config.get<string>('RABBITMQ_ENABLED', 'false') === 'true',
    queue: config.get<string>('TRAINING_QUEUE', 'cdss.training'),
    pollMs: integer('TRAINING_DISPATCH_POLL_MS', 5000, 100, 60000),
    redeliveryMs: integer('TRAINING_REDELIVERY_MS', 30000, 1000, 3600000),
    leaseSeconds: integer('TRAINING_LEASE_SECONDS', 300, 5, 86400),
    maxAttempts: integer('TRAINING_MAX_ATTEMPTS', 3, 1, 20),
  };
}
