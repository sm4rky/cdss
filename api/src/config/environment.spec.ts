import { validateEnvironment } from './environment';
import { ConfigService } from '@nestjs/config';
import { rabbitmqConfig } from '@/rabbitmq/rabbitmq.config';
const valid = {
  DATABASE_URL: 'postgresql://localhost/test',
  COGNITO_DOMAIN: 'https://example.com',
  COGNITO_USER_POOL_ID: 'us-east-1_Test',
  COGNITO_APP_CLIENT_ID: 'client',
};
describe('startup configuration', () => {
  it('accepts development with optional features disabled', () =>
    expect(validateEnvironment(valid)).toEqual(valid));
  it.each([
    'DATABASE_URL',
    'COGNITO_DOMAIN',
    'COGNITO_USER_POOL_ID',
    'COGNITO_APP_CLIENT_ID',
  ])('requires %s', (name) => {
    expect(() => validateEnvironment({ ...valid, [name]: '' })).toThrow(name);
  });
  it.each([
    'RABBITMQ_ENABLED',
    'REDIS_ENABLED',
    'RATE_LIMIT_ENABLED',
    'PUSH_ENABLED',
  ])('rejects invalid %s', (name) => {
    expect(() => validateEnvironment({ ...valid, [name]: 'yes' })).toThrow(
      name,
    );
  });
  it('requires compatible training token only when enabled', () => {
    const settings = {
      ...valid,
      RABBITMQ_ENABLED: 'true',
      RABBITMQ_URL: 'amqp://localhost',
    };
    expect(() => validateEnvironment(settings)).toThrow(
      'TRAINING_WORKER_TOKEN',
    );
    expect(() =>
      validateEnvironment({
        ...settings,
        TRAINING_WORKER_TOKEN: 'contains space',
      }),
    ).toThrow('TRAINING_WORKER_TOKEN');
    expect(() =>
      validateEnvironment({
        ...settings,
        TRAINING_WORKER_TOKEN: 'private-token',
      }),
    ).not.toThrow();
  });
  it.each(['NaN', 'Infinity', '-1', '1.5', '999999', ''])(
    'rejects numeric setting %s',
    (value) => {
      expect(() =>
        rabbitmqConfig(
          new ConfigService({ RABBITMQ_CONNECTION_TIMEOUT: value }),
        ),
      ).toThrow('RABBITMQ_CONNECTION_TIMEOUT');
    },
  );
  it('does not disclose invalid connection secrets', () => {
    const secret = 'private-sentinel';
    try {
      validateEnvironment({
        ...valid,
        REDIS_ENABLED: 'true',
        REDIS_URL: secret,
      });
      throw new Error('accepted');
    } catch (error) {
      expect(String(error)).toContain('REDIS_URL');
      expect(String(error)).not.toContain(secret);
    }
  });
});
