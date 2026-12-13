import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { CognitoService } from '@/auth/cognito.service';
import { PrismaService } from '@/prisma/prisma.service';
import { RabbitmqModule } from '@/rabbitmq/rabbitmq.module';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';
const messageBody = () => ({ value: 1 });

jest.mock('@/prisma/prisma.service', () => ({ PrismaService: class {} }));

describe('Existing calculator API with unavailable RabbitMQ', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [
            () => ({
              RABBITMQ_ENABLED: 'true',
              RABBITMQ_URL: 'amqp://127.0.0.1:1',
              RABBITMQ_CONNECTION_TIMEOUT: '1',
              RABBITMQ_RECONNECT_DELAY: '1',
            }),
          ],
        }),
        CalculatorsModule,
        RabbitmqModule,
      ],
    })
      .overrideProvider(CognitoService)
      .useValue({})
      .overrideProvider(PrismaService)
      .useValue({ calculator: { findMany: jest.fn().mockResolvedValue([]) } })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      { logger: false },
    );
    app.setGlobalPrefix('api/v1');
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
  }, 15000);

  it('serves unrelated HTTP requests and rejects unavailable publications', async () => {
    const messaging = app.get(RabbitmqService);
    expect(messaging.isAvailable()).toBe(false);
    await expect(
      messaging.publish(messageBody(), 'test.event'),
    ).rejects.toThrow('unavailable');
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/calculators/public',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });
});
