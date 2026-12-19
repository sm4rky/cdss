import { ConfigService } from '@nestjs/config';
import { rabbitmqConfig } from '@/rabbitmq/rabbitmq.config';
import { trainingConfig } from '@/training/training.config';
import { pushConfig } from '@/push/push.config';

export function feature(config: ConfigService, name: string): boolean {
  const value = config.get<string>(name, 'false');
  if (!['true', 'false'].includes(value))
    throw new Error(name + ' must be true or false.');
  return value === 'true';
}

export function validateEnvironment(values: Record<string, unknown>) {
  const config = new ConfigService(values);
  const required = (name: string) => {
    const value = config.get<string>(name);
    if (!value?.trim()) throw new Error(name + ' is required.');
    return value;
  };
  const url = (name: string, protocols: string[]) => {
    try {
      const parsed = new URL(required(name));
      if (!protocols.includes(parsed.protocol) || !parsed.hostname)
        throw new Error();
    } catch {
      throw new Error(
        name + ' must be a valid URL using ' + protocols.join(' or ') + '.',
      );
    }
  };
  url('DATABASE_URL', ['postgres:', 'postgresql:']);
  required('COGNITO_APP_CLIENT_ID');
  if (!/^[a-z]{2}(?:-[a-z]+)+-\d_\w+$/.test(required('COGNITO_USER_POOL_ID')))
    throw new Error('COGNITO_USER_POOL_ID must be a valid user pool ID.');
  try {
    const domain = new URL(required('COGNITO_DOMAIN'));
    if (
      domain.protocol !== 'https:' ||
      domain.pathname !== '/' ||
      domain.search ||
      domain.hash ||
      domain.username ||
      domain.password
    )
      throw new Error();
  } catch {
    throw new Error('COGNITO_DOMAIN must be an HTTPS origin.');
  }
  for (const [flag, name] of [
    ['REDIS_ENABLED', 'REDIS_URL'],
    ['RATE_LIMIT_ENABLED', 'RATE_LIMIT_REDIS_URL'],
  ]) {
    if (feature(config, flag)) url(name, ['redis:', 'rediss:']);
  }
  if (rabbitmqConfig(config).enabled) {
    const token = required('TRAINING_WORKER_TOKEN');
    if (!/^\S+$/.test(token))
      throw new Error('TRAINING_WORKER_TOKEN must not contain whitespace.');
    trainingConfig(config);
  }
  pushConfig(config);
  return values;
}
