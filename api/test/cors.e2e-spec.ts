import { ConfigService } from '@nestjs/config';
import { Controller, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { corsConfig } from '@/cors.config';

@Controller('api/v1')
class CorsProbeController {
  @Get('cors-probe')
  probe() {
    return { ok: true };
  }
}

describe('API cross-origin requests', () => {
  let app: NestFastifyApplication;

  async function start(origins?: string) {
    const module = await Test.createTestingModule({
      controllers: [CorsProbeController],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.enableCors(
      corsConfig(new ConfigService({ CORS_ALLOWED_ORIGINS: origins })),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  }

  afterEach(async () => {
    await app?.close();
  });

  it('allows configured frontend origins and bearer-authenticated preflights', async () => {
    await start(' https://cdssplatform.com, https://www.cdssplatform.com ');
    for (const origin of [
      'https://cdssplatform.com',
      'https://www.cdssplatform.com',
    ]) {
      const response = await app.inject({
        method: 'OPTIONS',
        url: '/api/v1/training-runs',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,content-type',
        },
      });
      expect(response.statusCode).toBe(204);
      expect(response.headers['access-control-allow-origin']).toBe(origin);
      expect(response.headers['access-control-allow-headers']).toContain(
        'Authorization',
      );
      expect(response.headers['access-control-allow-headers']).toContain(
        'Content-Type',
      );
      expect(
        response.headers['access-control-allow-credentials'],
      ).toBeUndefined();
    }
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/training-runs/events',
      headers: { origin: 'https://cdssplatform.com' },
    });
    expect(response.headers['access-control-allow-origin']).toBe(
      'https://cdssplatform.com',
    );
  });

  it('omits access for an origin outside the configured list', async () => {
    await start('https://cdssplatform.com');
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/calculators',
      headers: { origin: 'https://unlisted.example' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('keeps same-origin requests working with an empty origin list', async () => {
    await start();
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/cors-probe',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
