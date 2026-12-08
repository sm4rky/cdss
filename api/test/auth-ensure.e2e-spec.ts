import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { AuthModule } from '../src/auth/auth.module';
import { CognitoService } from '../src/auth/cognito.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('POST auth/ensure (local PostgreSQL, mocked Cognito)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let sub: string;
  let fetchMock: jest.SpyInstance;
  const request = (body?: object, token = 'synthetic-access-token') =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/ensure',
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(body ? { payload: body } : {}),
    });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [
            () => ({
              DATABASE_URL: process.env.DATABASE_URL,
              COGNITO_USER_POOL_ID: 'us-east-1_TestPool',
              COGNITO_APP_CLIENT_ID: 'testclient',
              COGNITO_DOMAIN:
                'https://example.auth.us-east-1.amazoncognito.com',
            }),
          ],
        }),
        AuthModule,
      ],
    }).compile();
    const cognito = module.get(CognitoService);
    jest.spyOn(cognito, 'verifyAccessToken').mockImplementation(() =>
      Promise.resolve({
        sub,
        iss: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_TestPool',
        client_id: 'testclient',
        token_use: 'access',
        scope: 'openid email profile',
        auth_time: 1,
        iat: 1,
        exp: 9999999999,
        jti: 'test',
        origin_jti: 'test-origin',
        username: 'test',
        version: 2,
      }),
    );
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      { logger: false },
    );
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
    await prisma.$queryRaw`SELECT 1`;
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });
  beforeEach(() => {
    sub = `ensure-test-${randomUUID()}`;
    fetchMock.mockReset();
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ sub, name: 'Test User' }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
  });
  afterEach(async () => {
    if (prisma && sub) await prisma.user.deleteMany({ where: { sub } });
  });
  afterAll(async () => {
    fetchMock?.mockRestore();
    await app?.close();
    jest.restoreAllMocks();
  });

  it('requires a bearer token', async () => {
    expect((await request(undefined, '')).statusCode).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('concurrent and repeated ensure creates one PUBLIC user', async () => {
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => request()),
    );
    expect(responses.map((r) => r.statusCode)).toEqual(Array(8).fill(200));
    expect(
      new Set(responses.map((r) => r.json<{ id: string }>().id)).size,
    ).toBe(1);
    expect(responses[0].json()).toMatchObject({
      name: 'Test User',
      role: 'PUBLIC',
    });
    expect(responses[0].headers['cache-control']).toBe('no-store');
    expect((await request({})).statusCode).toBe(200);
    expect(await prisma.user.count({ where: { sub } })).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.auth.us-east-1.amazoncognito.com/oauth2/userInfo',
      expect.objectContaining({
        headers: { Authorization: 'Bearer synthetic-access-token' },
        redirect: 'error',
      }),
    );
  });
  it('updates name while preserving CLINICIAN and exposes the same me contract', async () => {
    await prisma.user.create({
      data: { sub, name: 'Old Name', role: 'CLINICIAN' },
    });
    const response = await request();
    expect(response.json()).toMatchObject({
      name: 'Test User',
      role: 'CLINICIAN',
    });
    const me = await app.inject({
      url: '/api/v1/auth/me',
      headers: { authorization: 'Bearer synthetic-access-token' },
    });
    expect(me.json()).toEqual(response.json());
  });
  it.each([{ sub: 'untrusted' }, { name: 'untrusted' }, { role: 'CLINICIAN' }])(
    'ignores client-controlled profile fields',
    async (body) => {
      const response = await request(body);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        name: 'Test User',
        role: 'PUBLIC',
      });
      expect(await prisma.user.count({ where: { sub } })).toBe(1);
    },
  );
  it('rejects a mismatched subject without creating a user', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ sub: 'other' }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect((await request()).statusCode).toBe(401);
    expect(await prisma.user.count({ where: { sub } })).toBe(0);
  });
  it('returns 503 for an invalid upstream profile and 401 for rejected tokens', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    );
    expect((await request()).statusCode).toBe(503);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect((await request()).statusCode).toBe(401);
    expect(await prisma.user.count({ where: { sub } })).toBe(0);
  });
});
