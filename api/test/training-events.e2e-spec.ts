import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { corsConfig } from '@/cors.config';
import { UnauthorizedException } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { finalize } from 'rxjs';
import { CognitoService } from '@/auth/cognito.service';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { ClinicianGuard } from '@/auth/clinician.guard';
import { PrismaService } from '@/prisma/prisma.service';
import {
  TrainingEventsController,
  TrainingEventsGuard,
} from '@/training/training-events.controller';
import { TrainingEventsService } from '@/training/training-events.service';
import { TrainingController } from '@/training/training.controller';
import { TrainingService } from '@/training/training.service';
import { CalculatorManagementService } from '@/calculators/calculator-management.service';

describe('Training SSE over Fastify HTTP', () => {
  let app: NestFastifyApplication;
  let events: TrainingEventsService;
  let url: string;
  let closed = false;
  const aborted: AbortController[] = [];
  const detail = jest.fn().mockResolvedValue({ id: 'detail' });
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [RateLimitModule],
      controllers: [TrainingEventsController, TrainingController],
      providers: [
        TrainingEventsService,
        AccessTokenGuard,
        ClinicianGuard,
        TrainingEventsGuard,
        {
          provide: CognitoService,
          useValue: {
            verifyAccessToken: (token: string) => {
              if (token === 'invalid') throw new UnauthorizedException();
              return Promise.resolve({
                sub: token,
                exp:
                  token === 'expired'
                    ? 1
                    : token === 'missing-exp'
                      ? undefined
                      : Math.floor(Date.now() / 1000) +
                        (token === 'short' ? 2 : 60),
              });
            },
          },
        },
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: ({ where }: { where: { sub: string } }) =>
                Promise.resolve({
                  id: 'actor',
                  role: where.sub === 'public' ? 'PUBLIC' : 'CLINICIAN',
                }),
            },
          },
        },
        { provide: TrainingService, useValue: { detail } },
        { provide: CalculatorManagementService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.setGlobalPrefix('api/v1');
    app.enableCors(
      corsConfig(
        new ConfigService({ CORS_ALLOWED_ORIGINS: 'https://cdssplatform.com' }),
      ),
    );
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    events = app.get(TrainingEventsService);
  });
  afterEach(() => {
    for (const controller of aborted.splice(0)) controller.abort();
  });
  afterAll(async () => {
    if (!closed) await app?.close();
  });

  it.each([
    ['', 401],
    ['invalid', 401],
    ['public', 403],
    ['expired', 401],
    ['missing-exp', 401],
  ] as const)('rejects %s before opening a stream', async (token, status) => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/training-runs/events',
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    expect(response.statusCode).toBe(status);
    expect(response.headers['content-type']).toContain('application/json');
    expect(detail).not.toHaveBeenCalled();
  });

  it('streams ready and changes using SSE headers and releases the subscription on disconnect', async () => {
    const complete = jest.fn();
    const stream = events.stream.bind(events);
    const spy = jest
      .spyOn(events, 'stream')
      .mockImplementation((expiry) => stream(expiry).pipe(finalize(complete)));
    const controller = new AbortController();
    aborted.push(controller);
    const response = await fetch(`${url}/api/v1/training-runs/events`, {
      headers: {
        Authorization: 'Bearer clinician',
        Origin: 'https://cdssplatform.com',
      },
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe(
      'https://cdssplatform.com',
    );
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('x-accel-buffering')).toBe('no');
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (!text.includes('event: ready'))
      text += decoder.decode((await reader.read()).value);
    events.statusChanged('run-id', 'SUCCEEDED');
    while (!text.includes('SUCCEEDED'))
      text += decoder.decode((await reader.read()).value);
    expect(text).toContain('event: training-run.status-changed');
    expect(text).toContain('"trainingRunId":"run-id"');
    expect(text).not.toMatch(/report|proposedFormula|accessToken|Bearer/);
    expect(detail).not.toHaveBeenCalled();
    controller.abort();
    await reader.cancel().catch(() => undefined);
    for (let i = 0; i < 50 && !complete.mock.calls.length; i++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    expect(complete).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('closes the HTTP stream at token expiry; reconnect returns ready without replay', async () => {
    events.statusChanged('missed-run', 'SUCCEEDED');
    const controller = new AbortController();
    aborted.push(controller);
    const response = await fetch(`${url}/api/v1/training-runs/events`, {
      headers: {
        Authorization: 'Bearer short',
        'Last-Event-ID': 'old-connection',
      },
      signal: controller.signal,
    });
    const reader = response.body!.getReader();
    let text = '';
    const decoder = new TextDecoder();
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value);
    }
    expect(text).toContain('event: ready');
    expect(text).not.toContain('missed-run');
  });

  it('completes open streams before Fastify shutdown waits for connections', async () => {
    const response = await fetch(`${url}/api/v1/training-runs/events`, {
      headers: { Authorization: 'Bearer clinician' },
    });
    const reader = response.body!.getReader();
    await reader.read();
    const closing = app.close();
    while (!(await reader.read()).done) {
      /* Drain the completed response. */
    }
    await closing;
    closed = true;
  });
});
