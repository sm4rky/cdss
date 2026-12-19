import { ConfigService } from '@nestjs/config';

export function rabbitmqConfig(config: ConfigService) {
  const flag = config.get<string>('RABBITMQ_ENABLED', 'false');
  if (!['true', 'false'].includes(flag))
    throw new Error('RABBITMQ_ENABLED must be true or false.');
  const enabled = flag === 'true';
  const integer = (
    name: string,
    fallback: number,
    min: number,
    max: number,
  ) => {
    const raw = config.get<string>(name, String(fallback));
    const value = Number(raw);
    if (
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(value) ||
      value < min ||
      value > max
    )
      throw new Error('Invalid ' + name + '.');
    return value;
  };
  const url = config.get<string>('RABBITMQ_URL');
  const exchange = config.get<string>('RABBITMQ_EXCHANGE', 'cdss');
  if (enabled) {
    try {
      const parsed = new URL(url ?? '');
      if (!['amqp:', 'amqps:'].includes(parsed.protocol) || !parsed.hostname)
        throw new Error();
    } catch {
      throw new Error('RABBITMQ_URL must be a valid amqp:// or amqps:// URL.');
    }
    if (!exchange.trim())
      throw new Error('RABBITMQ_EXCHANGE must not be empty.');
  }
  return {
    enabled,
    url,
    exchange,
    heartbeat: integer('RABBITMQ_HEARTBEAT', 60, 0, 65535),
    connectionTimeout: integer('RABBITMQ_CONNECTION_TIMEOUT', 10, 1, 300),
    reconnectDelay: integer('RABBITMQ_RECONNECT_DELAY', 5, 1, 300),
  };
}
