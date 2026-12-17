import { UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { CognitoService } from '@/auth/cognito.service';
import { PrismaService } from '@/prisma/prisma.service';
import { Prisma } from '@/generated/prisma/client';
import { PushModule } from '@/push/push.module';

type NotificationResponse = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: { url: string } | null;
  readAt: string | null;
  createdAt: string;
};
type Page = {
  items: NotificationResponse[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

describe('Notification inbox (disposable PostgreSQL)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let publicId: string;
  let clinicianId: string;
  const marker = randomUUID();
  const call = (method: 'GET' | 'POST', path = '', token = 'public') =>
    app.inject({
      method,
      url: '/api/v1/notifications' + path,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  beforeAll(async () => {
    if (!process.env.PUSH_TEST_DATABASE_URL)
      throw new Error(
        'Set PUSH_TEST_DATABASE_URL to a migrated disposable PostgreSQL database.',
      );
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [
            () => ({
              DATABASE_URL: process.env.PUSH_TEST_DATABASE_URL,
              PUSH_ENABLED: 'false',
            }),
          ],
        }),
        PushModule,
      ],
    })
      .overrideProvider(CognitoService)
      .useValue({
        verifyAccessToken: (token: string) => {
          if (!['public', 'clinician', 'missing'].includes(token))
            throw new UnauthorizedException();
          return Promise.resolve({ sub: marker + token, exp: 9999999999 });
        },
      })
      .compile();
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
    publicId = (
      await prisma.user.create({
        data: { sub: marker + 'public', role: 'PUBLIC' },
      })
    ).id;
    clinicianId = (
      await prisma.user.create({
        data: { sub: marker + 'clinician', role: 'CLINICIAN' },
      })
    ).id;
  });
  afterEach(async () => {
    await prisma.notification.deleteMany({
      where: { userId: { in: [publicId, clinicianId] } },
    });
  });
  afterAll(async () => {
    if (prisma)
      await prisma.user.deleteMany({ where: { sub: { startsWith: marker } } });
    await app?.close();
  });
  function notification(userId = publicId, readAt: Date | null = null) {
    return prisma.notification.create({
      data: {
        userId,
        type: 'TRAINING_SUCCEEDED',
        title: 'Training completed',
        body: 'Your training results are ready.',
        data: { url: '/training/' + randomUUID() },
        readAt,
      },
    });
  }

  it('requires authentication and a stored user on both routes', async () => {
    for (const token of ['', 'invalid']) {
      expect((await call('GET', '', token)).statusCode).toBe(401);
      expect(
        (await call('POST', '/' + randomUUID() + '/read', token)).statusCode,
      ).toBe(401);
    }
    expect((await call('GET', '', 'missing')).statusCode).toBe(404);
    expect(
      (await call('POST', '/' + randomUUID() + '/read', 'missing')).statusCode,
    ).toBe(404);
  });

  it('returns the existing empty pagination envelope even when push is disabled', async () => {
    const response = await call('GET');
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json<Page>()).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 0,
    });
  });

  it('paginates only the current user notifications, newest first with stable ID ties', async () => {
    const rows = [];
    for (let i = 0; i < 5; i++) {
      rows.push(
        await prisma.notification.create({
          data: {
            userId: publicId,
            type: 'TEST',
            title: `Update ${i}`,
            body: 'Update available.',
            createdAt: new Date(
              i < 3 ? '2026-12-01T00:00:00Z' : `2026-12-0${i + 1}T00:00:00Z`,
            ),
            data: i === 0 ? Prisma.DbNull : { url: '/calculators' },
          },
        }),
      );
    }
    await notification(clinicianId);
    const expected = rows
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      )
      .map((n) => n.id);
    const collected: string[] = [];
    for (let page = 1; page <= 3; page++) {
      const response = await call('GET', `?page=${page}&pageSize=2`);
      expect(response.statusCode).toBe(200);
      const data = response.json<Page>();
      expect(data).toMatchObject({
        total: 5,
        page,
        pageSize: 2,
        totalPages: 3,
      });
      collected.push(...data.items.map((n) => n.id));
      for (const n of data.items) {
        expect(Object.keys(n).sort()).toEqual([
          'body',
          'createdAt',
          'data',
          'id',
          'readAt',
          'title',
          'type',
        ]);
        expect(n.readAt).toBeNull();
      }
    }
    expect(collected).toEqual(expected);
    const outside = (await call('GET', '?page=4&pageSize=2')).json<Page>();
    expect(outside).toMatchObject({ items: [], total: 5, totalPages: 3 });
    const clinician = (await call('GET', '', 'clinician')).json<Page>();
    expect(clinician.total).toBe(1);
    expect(collected).not.toContain(clinician.items[0].id);
  });

  it.each([
    'page=0',
    'page=-1',
    'page=1.5',
    'page=x',
    'page=1000001',
    'pageSize=0',
    'pageSize=101',
    'pageSize=x',
    'userId=spoofed',
  ])(
    'validates pagination and rejects unknown query parameters: %s',
    async (query) => {
      expect((await call('GET', '?' + query)).statusCode).toBe(400);
    },
  );

  it('marks a notification read once under concurrent requests and preserves its first readAt', async () => {
    const n = await notification();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => call('POST', '/' + n.id + '/read')),
    );
    expect(responses.map((r) => r.statusCode)).toEqual([
      200, 200, 200, 200, 200,
    ]);
    const values = responses.map((r) => r.json<NotificationResponse>().readAt);
    expect(values[0]).not.toBeNull();
    expect(new Set(values).size).toBe(1);
    expect(responses[0].headers['cache-control']).toBe('no-store');
    const repeated = (
      await call('POST', '/' + n.id + '/read')
    ).json<NotificationResponse>();
    expect(repeated.readAt).toBe(values[0]);
    const stored = await prisma.notification.findUniqueOrThrow({
      where: { id: n.id },
    });
    expect(stored.readAt?.toISOString()).toBe(values[0]);
    expect((await call('GET')).json<Page>().items[0]).toEqual(repeated);
  });

  it('keeps an already-read timestamp unchanged and supports CLINICIAN readers', async () => {
    const readAt = new Date('2026-01-01T00:00:00Z');
    const n = await notification(clinicianId, readAt);
    const response = await call('POST', '/' + n.id + '/read', 'clinician');
    expect(response.statusCode).toBe(200);
    expect(response.json<NotificationResponse>().readAt).toBe(
      readAt.toISOString(),
    );
  });

  it('returns the same 404 for absent and foreign notifications without changing their read status', async () => {
    const foreign = await notification(clinicianId);
    const denied = await call('POST', '/' + foreign.id + '/read');
    const missing = await call('POST', '/' + randomUUID() + '/read');
    expect(denied.statusCode).toBe(404);
    expect(missing.statusCode).toBe(404);
    expect(denied.json()).toEqual(missing.json());
    expect(
      await prisma.notification.findUnique({ where: { id: foreign.id } }),
    ).toMatchObject({ readAt: null });
    expect((await call('POST', '/invalid/read')).statusCode).toBe(400);
  });
});
