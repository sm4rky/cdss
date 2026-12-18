import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { RateLimitStorage } from '@/rate-limit/rate-limit.storage';
import { CalculatorsController } from '@/calculators/calculators.controller';
import { CalculatorsService } from '@/calculators/calculators.service';
import { AssessmentExecutionController } from '@/assessments/assessments.controller';
import { AssessmentsService } from '@/assessments/assessments.service';
import { TrainingController } from '@/training/training.controller';
import { CalculatorManagementService } from '@/calculators/calculator-management.service';
import { TrainingService } from '@/training/training.service';
import { CognitoService } from '@/auth/cognito.service';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { ClinicianGuard } from '@/auth/clinician.guard';
import { OptionalAccessTokenGuard } from '@/assessments/optional-access-token.guard';
import { PrismaService } from '@/prisma/prisma.service';
import { RateLimitPolicy } from '@/rate-limit/rate-limit.constants';
import { UnauthorizedException } from '@nestjs/common';

describe('HTTP rate limiting and authentication order', () => {
  let app: NestFastifyApplication;
  const submit = jest.fn(() => ({ ok: true }));
  const create = jest.fn(() => ({ id: 'run' }));
  const increment = jest.fn<
    Promise<{
      totalHits: number;
      timeToExpire: number;
      isBlocked: boolean;
      timeToBlockExpire: number;
    }>,
    [string, RateLimitPolicy]
  >();
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [RateLimitModule],
      controllers: [
        CalculatorsController,
        AssessmentExecutionController,
        TrainingController,
      ],
      providers: [
        AccessTokenGuard,
        ClinicianGuard,
        OptionalAccessTokenGuard,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: ({ where }: { where: { sub: string } }) =>
                Promise.resolve({ id: where.sub, role: 'CLINICIAN' }),
            },
          },
        },
        {
          provide: CognitoService,
          useValue: {
            verifyAccessToken: (token: string) => {
              if (token === 'bad') throw new UnauthorizedException();
              return Promise.resolve({
                sub: token,
                exp: Date.now() / 1000 + 3600,
              });
            },
          },
        },
        {
          provide: CalculatorsService,
          useValue: { getPublicCalculators: () => [] },
        },
        {
          provide: AssessmentsService,
          useValue: { execute: submit, form: () => ({ questions: [] }) },
        },
        { provide: CalculatorManagementService, useValue: {} },
        {
          provide: TrainingService,
          useValue: { createRun: create, preview: () => ({ canTrain: true }) },
        },
      ],
    })
      .overrideProvider(RateLimitStorage)
      .useValue({ enabled: true, increment, warning: jest.fn() })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    increment.mockResolvedValue({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });
  it('returns 429 and Retry-After without executing submission', async () => {
    increment.mockResolvedValue({
      totalHits: 11,
      timeToExpire: 30,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/calculators/id/assessments',
      payload: {},
    });
    expect(response.statusCode).toBe(429);
    expect(response.headers['retry-after']).toBe('60');
    expect(submit).not.toHaveBeenCalled();
  });
  it('rejects invalid authentication before user-policy counters', async () => {
    for (const headers of [{}, { authorization: 'Bearer bad' }]) {
      const response = await app.inject({
        method: 'POST',
        url: '/training-runs',
        headers,
        payload: {},
      });
      expect(response.statusCode).toBe(401);
    }
    expect(increment).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  it('uses verified identity and ignores user headers', async () => {
    await app.inject({
      method: 'POST',
      url: '/training-runs',
      headers: { authorization: 'Bearer user', 'x-user-id': 'forged' },
      payload: {},
    });
    const first = increment.mock.calls[0][0];
    await app.inject({
      method: 'POST',
      url: '/training-runs?different=1',
      headers: { authorization: 'Bearer user', 'x-user-id': 'other' },
      payload: {},
    });
    expect(increment.mock.calls[1][0]).toBe(first);
    expect(create).toHaveBeenCalledTimes(2);
  });
  it('cannot bypass IP policies using forwarding headers, query strings or resource IDs', async () => {
    for (const url of [
      '/calculators/00000000-0000-4000-8000-000000000001/assessments?x=1',
      '/calculators/00000000-0000-4000-8000-000000000002/assessments?x=2',
    ])
      await app.inject({
        method: 'POST',
        url,
        headers: { 'x-forwarded-for': url },
        payload: {},
      });
    expect(increment.mock.calls[0][0]).toBe(increment.mock.calls[1][0]);
  });
  it('preserves clinical availability but fails training closed during storage failure', async () => {
    increment.mockRejectedValue(new Error('storage'));
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/calculators/00000000-0000-4000-8000-000000000001/assessments',
          payload: {},
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/training-runs',
          headers: { authorization: 'Bearer user' },
          payload: {},
        })
      ).statusCode,
    ).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });
});
