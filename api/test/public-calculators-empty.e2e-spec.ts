import { CognitoService } from '@/auth/cognito.service';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { PrismaService } from '@/prisma/prisma.service';

jest.mock('@/prisma/prisma.service', () => ({ PrismaService: class {} }));

describe('Public calculators endpoint', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [CalculatorsModule],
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
  });

  it('returns HTTP 200 and an empty array without authentication when nothing is published', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/calculators/public',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });
});
