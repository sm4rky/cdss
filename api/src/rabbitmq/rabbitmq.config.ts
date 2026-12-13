import { ConfigService } from '@nestjs/config';

export function rabbitmqConfig(config: ConfigService) {
  return {
    enabled: config.get<string>('RABBITMQ_ENABLED', 'false') === 'true',
    url: config.get<string>('RABBITMQ_URL'),
    exchange: config.get<string>('RABBITMQ_EXCHANGE', 'cdss'),
    heartbeat: Number(config.get<string>('RABBITMQ_HEARTBEAT', '60')),
    connectionTimeout: Number(
      config.get<string>('RABBITMQ_CONNECTION_TIMEOUT', '10'),
    ),
    reconnectDelay: Number(config.get<string>('RABBITMQ_RECONNECT_DELAY', '5')),
  };
}
