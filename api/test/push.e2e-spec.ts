import { ValidationPipe, UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { CognitoService } from '@/auth/cognito.service';
import { PrismaService } from '@/prisma/prisma.service';
import { PushModule } from '@/push/push.module';
import { PushTransport } from '@/push/push-transport';
import { PushDispatcher } from '@/push/push-dispatcher';
import { NotificationsService } from '@/push/notifications.service';

describe('Web Push (disposable PostgreSQL, mocked provider)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let transport: PushTransport;
  let dispatcher: PushDispatcher;
  let notifications: NotificationsService;
  let sender: jest.SpyInstance;
  let userId: string;
  let clinicianId: string;
  const marker = randomUUID();
  const vapidKey = createECDH('prime256v1');
  vapidKey.generateKeys();
  const vapid = {
    publicKey: vapidKey.getPublicKey().toString('base64url'),
    privateKey: vapidKey.getPrivateKey().toString('base64url'),
  };
  const ids: string[] = [];
  const call = (
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    payload?: object,
    token = 'public',
  ) =>
    app.inject({
      method,
      url: '/api/v1/push/' + path,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(payload ? { payload } : {}),
    });
  function subscription() {
    const key = createECDH('prime256v1');
    key.generateKeys();
    return {
      expirationTime: null,
      endpoint: 'https://fcm.googleapis.com/fcm/send/' + randomUUID(),
      keys: {
        p256dh: key.getPublicKey().toString('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    };
  }
  const message = () => ({
    userId,
    type: 'TEST_UPDATE',
    title: 'CDSS update',
    body: 'An update is available.',
    url: '/calculators',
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
              PUSH_ENABLED: 'true',
              VAPID_SUBJECT: 'mailto:admin@example.com',
              VAPID_PUBLIC_KEY: vapid.publicKey,
              VAPID_PRIVATE_KEY: vapid.privateKey,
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
    prisma = module.get(PrismaService);
    transport = module.get(PushTransport);
    dispatcher = module.get(PushDispatcher);
    notifications = module.get(NotificationsService);
    // Tests drive dispatch explicitly and never contact real push services.
    jest.spyOn(dispatcher, 'onModuleInit').mockImplementation(() => {});
    sender = jest.spyOn(transport, 'send');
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
    userId = (
      await prisma.user.create({
        data: { sub: marker + 'public', role: 'PUBLIC' },
      })
    ).id;
    clinicianId = (
      await prisma.user.create({
        data: { sub: marker + 'clinician', role: 'CLINICIAN' },
      })
    ).id;
    ids.push(userId, clinicianId);
  });

  beforeEach(() => {
    sender
      .mockReset()
      .mockResolvedValue({ statusCode: 201, headers: {}, body: '' });
    transport.settings.enabled = true;
  });
  afterEach(async () => {
    await prisma.pushSubscription.deleteMany({
      where: { userId: { in: ids } },
    });
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  });
  afterAll(async () => {
    sender?.mockRestore();
    if (prisma && ids.length)
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await app?.close();
  });

  it('authenticates every endpoint; accepts registered PUBLIC and CLINICIAN users', async () => {
    for (const token of ['', 'invalid']) {
      expect((await call('GET', 'config', undefined, token)).statusCode).toBe(
        401,
      );
      expect(
        (await call('POST', 'subscriptions', subscription(), token)).statusCode,
      ).toBe(401);
      expect(
        (
          await call(
            'DELETE',
            'subscriptions',
            { endpoint: subscription().endpoint },
            token,
          )
        ).statusCode,
      ).toBe(401);
    }
    for (const token of ['public', 'clinician']) {
      const r = await call('GET', 'config', undefined, token);
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ enabled: true, publicKey: vapid.publicKey });
      expect(r.headers['cache-control']).toBe('no-store');
      expect(r.body).not.toContain(vapid.privateKey);
      expect(
        (await call('POST', 'subscriptions', subscription(), token)).statusCode,
      ).toBe(200);
    }
    expect((await call('GET', 'config', undefined, 'missing')).statusCode).toBe(
      404,
    );
  });

  it('registers idempotently, including simultaneous requests, and updates keys for its owner', async () => {
    const body = subscription();
    const requests = await Promise.all(
      Array.from({ length: 5 }, () => call('POST', 'subscriptions', body)),
    );
    expect(requests.map((r) => r.statusCode)).toEqual([
      200, 200, 200, 200, 200,
    ]);
    expect(new Set(requests.map((r) => r.json<{ id: string }>().id)).size).toBe(
      1,
    );
    expect(
      await prisma.pushSubscription.count({
        where: { endpoint: body.endpoint },
      }),
    ).toBe(1);
    const updated = { ...body, keys: subscription().keys };
    const r = await call('POST', 'subscriptions', updated);
    expect(r.statusCode).toBe(200);
    expect(r.json<{ id: string }>().id).toBe(
      requests[0].json<{ id: string }>().id,
    );
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: body.endpoint },
      }),
    ).toMatchObject({ userId, p256dh: updated.keys.p256dh });
    expect(Object.keys(r.json()).sort()).toEqual(['createdAt', 'id']);
  });

  it('never reassigns another account subscription; unregister is owner-only and repeatable', async () => {
    const body = subscription();
    await call('POST', 'subscriptions', body);
    expect(
      (
        await call(
          'POST',
          'subscriptions',
          { ...body, keys: subscription().keys },
          'clinician',
        )
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await call(
          'DELETE',
          'subscriptions',
          { endpoint: body.endpoint },
          'clinician',
        )
      ).statusCode,
    ).toBe(204);
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: body.endpoint },
      }),
    ).toMatchObject({ userId, p256dh: body.keys.p256dh, auth: body.keys.auth });
    for (let i = 0; i < 2; i++)
      expect(
        (await call('DELETE', 'subscriptions', { endpoint: body.endpoint }))
          .statusCode,
      ).toBe(204);
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: body.endpoint },
      }),
    ).toBeNull();
  });

  it('permits exactly one owner when two accounts register the same endpoint concurrently', async () => {
    const body = subscription();
    const responses = await Promise.all([
      call('POST', 'subscriptions', body),
      call(
        'POST',
        'subscriptions',
        { ...body, keys: subscription().keys },
        'clinician',
      ),
    ]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const stored = await prisma.pushSubscription.findUniqueOrThrow({
      where: { endpoint: body.endpoint },
    });
    expect(stored.userId).toBe(
      responses[0].statusCode === 200 ? userId : clinicianId,
    );
  });

  it('validates endpoints, keys and unknown fields without sending network requests', async () => {
    const body = subscription();
    for (const bad of [
      { ...body, endpoint: 'https://127.0.0.1/private' },
      { ...body, endpoint: 'http://fcm.googleapis.com/test' },
      { ...body, keys: { ...body.keys, auth: 'bad' } },
      {
        ...body,
        keys: { ...body.keys, p256dh: randomBytes(65).toString('base64url') },
      },
      { ...body, userId: clinicianId },
      { ...body, keys: [] },
      { endpoint: body.endpoint },
    ])
      expect((await call('POST', 'subscriptions', bad)).statusCode).toBe(400);
    expect(sender).not.toHaveBeenCalled();
  });

  it('is optional: disabled config hides the key, rejects registration, and still permits removal', async () => {
    const body = subscription();
    await call('POST', 'subscriptions', body);
    transport.settings.enabled = false;
    expect((await call('GET', 'config')).json()).toEqual({
      enabled: false,
      publicKey: null,
    });
    expect(
      (await call('POST', 'subscriptions', subscription())).statusCode,
    ).toBe(503);
    await dispatcher.dispatchDue();
    expect(sender).not.toHaveBeenCalled();
    expect(
      (await call('DELETE', 'subscriptions', { endpoint: body.endpoint }))
        .statusCode,
    ).toBe(204);
  });

  it('enqueues only the recipient devices, dispatches once under concurrent pollers, and records provider acceptance', async () => {
    for (let i = 0; i < 3; i++)
      await call('POST', 'subscriptions', subscription());
    await call('POST', 'subscriptions', subscription(), 'clinician');
    const n = await notifications.create(message());
    expect(
      await prisma.pushDelivery.count({ where: { notificationId: n.id } }),
    ).toBe(3);
    expect(sender).not.toHaveBeenCalled();
    const other = new PushDispatcher(prisma, transport);
    await Promise.all([dispatcher.dispatchDue(), other.dispatchDue()]);
    const rows = await prisma.pushDelivery.findMany({
      where: { notificationId: n.id },
    });
    expect(
      rows.every(
        (r) => r.status === 'SENT' && r.attemptCount === 1 && r.sentAt !== null,
      ),
    ).toBe(true);
    expect(sender).toHaveBeenCalledTimes(3);
    for (const args of sender.mock.calls as unknown[][]) {
      expect(args[1]).toEqual({
        notificationId: n.id,
        title: n.title,
        body: n.body,
        url: '/calculators',
      });
    }
    await dispatcher.dispatchDue();
    expect(sender).toHaveBeenCalledTimes(3);
  });

  it('rolls back notification and delivery creation with the caller transaction, before any send', async () => {
    await call('POST', 'subscriptions', subscription());
    await expect(
      prisma.$transaction(async (tx) => {
        await notifications.create(message(), tx);
        await dispatcher.dispatchDue();
        expect(sender).not.toHaveBeenCalled();
        throw new Error('Domain write failed');
      }),
    ).rejects.toThrow('Domain write failed');
    expect(await prisma.notification.count({ where: { userId } })).toBe(0);
    expect(await prisma.pushDelivery.count()).toBe(0);
  });

  it('retains in-app notifications for users without subscribed devices', async () => {
    const n = await notifications.create(message());
    expect(
      await prisma.pushDelivery.count({ where: { notificationId: n.id } }),
    ).toBe(0);
    expect(
      await prisma.notification.findUnique({ where: { id: n.id } }),
    ).not.toBeNull();
    await dispatcher.dispatchDue();
    expect(sender).not.toHaveBeenCalled();
  });

  it('persists backoff and resumes a transient failure through a fresh dispatcher', async () => {
    await call('POST', 'subscriptions', subscription());
    const n = await notifications.create(message());
    sender.mockRejectedValueOnce({ statusCode: 503 });
    await dispatcher.dispatchDue();
    let row = await prisma.pushDelivery.findFirstOrThrow({
      where: { notificationId: n.id },
    });
    expect(row.status).toBe('PENDING');
    expect(row.attemptCount).toBe(1);
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 20000);
    await dispatcher.dispatchDue();
    expect(sender).toHaveBeenCalledTimes(1);
    await prisma.pushDelivery.update({
      where: { id: row.id },
      data: { nextAttemptAt: new Date(0) },
    });
    await new PushDispatcher(prisma, transport).dispatchDue();
    row = await prisma.pushDelivery.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(row.status).toBe('SENT');
    expect(row.attemptCount).toBe(2);
  });

  it('honors Retry-After and stops after the attempt limit', async () => {
    await call('POST', 'subscriptions', subscription());
    const n = await notifications.create(message());
    sender.mockRejectedValue({
      statusCode: 429,
      headers: { 'retry-after': '120' },
    });
    for (let i = 1; i <= 3; i++) {
      await dispatcher.dispatchDue();
      const row = await prisma.pushDelivery.findFirstOrThrow({
        where: { notificationId: n.id },
      });
      expect(row.attemptCount).toBe(i);
      expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 110000);
      expect(row.status).toBe(i < 3 ? 'PENDING' : 'FAILED');
      await prisma.pushDelivery.update({
        where: { id: row.id },
        data: { nextAttemptAt: new Date(0) },
      });
    }
    await dispatcher.dispatchDue();
    expect(sender).toHaveBeenCalledTimes(3);
  });

  it.each([404, 410])(
    'removes expired subscriptions on %s while retaining notifications',
    async (statusCode) => {
      const body = subscription();
      await call('POST', 'subscriptions', body);
      const n = await notifications.create(message());
      sender.mockRejectedValue({ statusCode });
      await dispatcher.dispatchDue();
      expect(
        await prisma.pushSubscription.findUnique({
          where: { endpoint: body.endpoint },
        }),
      ).toBeNull();
      expect(
        await prisma.pushDelivery.count({ where: { notificationId: n.id } }),
      ).toBe(0);
      expect(
        await prisma.notification.findUnique({ where: { id: n.id } }),
      ).not.toBeNull();
    },
  );

  it.each([400, 401, 403])(
    'keeps the subscription and marks permanent provider error %s as failed',
    async (statusCode) => {
      const body = subscription();
      await call('POST', 'subscriptions', body);
      const n = await notifications.create(message());
      sender.mockRejectedValue({ statusCode });
      await dispatcher.dispatchDue();
      expect(
        await prisma.pushSubscription.findUnique({
          where: { endpoint: body.endpoint },
        }),
      ).not.toBeNull();
      expect(
        await prisma.pushDelivery.findFirst({
          where: { notificationId: n.id },
        }),
      ).toMatchObject({ status: 'FAILED', attemptCount: 1 });
    },
  );

  it('recovers abandoned claims and fences late results from earlier attempts', async () => {
    await call('POST', 'subscriptions', subscription());
    const n = await notifications.create(message());
    let finish!: () => void;
    sender.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ statusCode: 201, headers: {}, body: '' });
        }),
    );
    const work = dispatcher.dispatchDue();
    while (!finish) await new Promise((resolve) => setTimeout(resolve, 5));
    const row = await prisma.pushDelivery.findFirstOrThrow({
      where: { notificationId: n.id },
    });
    await prisma.pushDelivery.update({
      where: { id: row.id },
      data: { attemptCount: 2, nextAttemptAt: new Date(Date.now() + 60000) },
    });
    finish();
    await work;
    expect(
      await prisma.pushDelivery.findUnique({ where: { id: row.id } }),
    ).toMatchObject({ status: 'PENDING', attemptCount: 2 });
    await prisma.pushDelivery.update({
      where: { id: row.id },
      data: { nextAttemptAt: new Date(0) },
    });
    await new PushDispatcher(prisma, transport).dispatchDue();
    expect(
      await prisma.pushDelivery.findUnique({ where: { id: row.id } }),
    ).toMatchObject({ status: 'SENT', attemptCount: 3 });
  });

  it('marks abandoned final attempts as failed without resending', async () => {
    await call('POST', 'subscriptions', subscription());
    const n = await notifications.create(message());
    await prisma.pushDelivery.updateMany({
      where: { notificationId: n.id },
      data: { attemptCount: 3, nextAttemptAt: new Date(0) },
    });
    await dispatcher.dispatchDue();
    expect(sender).not.toHaveBeenCalled();
    expect(
      await prisma.pushDelivery.findFirst({ where: { notificationId: n.id } }),
    ).toMatchObject({ status: 'FAILED' });
  });

  it('unregister before dispatch removes pending deliveries and preserves notification history', async () => {
    const body = subscription();
    await call('POST', 'subscriptions', body);
    const n = await notifications.create(message());
    await call('DELETE', 'subscriptions', { endpoint: body.endpoint });
    await dispatcher.dispatchDue();
    expect(sender).not.toHaveBeenCalled();
    expect(
      await prisma.notification.findUnique({ where: { id: n.id } }),
    ).not.toBeNull();
  });

  it('preserves rotated keys when an older send reports expiration', async () => {
    const body = subscription();
    await call('POST', 'subscriptions', body);
    await notifications.create(message());
    let rejectSend!: () => void;
    sender.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSend = () =>
            reject(Object.assign(new Error('Gone'), { statusCode: 410 }));
        }),
    );
    const work = dispatcher.dispatchDue();
    while (!rejectSend) await new Promise((resolve) => setTimeout(resolve, 5));
    const keys = subscription().keys;
    expect(
      (await call('POST', 'subscriptions', { ...body, keys })).statusCode,
    ).toBe(200);
    rejectSend();
    await work;
    expect(
      await prisma.pushSubscription.findUnique({
        where: { endpoint: body.endpoint },
      }),
    ).toMatchObject(keys);
  });

  it('tolerates unregister while a provider request is already in flight', async () => {
    const body = subscription();
    await call('POST', 'subscriptions', body);
    const n = await notifications.create(message());
    let finish!: () => void;
    sender.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ statusCode: 201, headers: {}, body: '' });
        }),
    );
    const work = dispatcher.dispatchDue();
    while (!finish) await new Promise((resolve) => setTimeout(resolve, 5));
    expect(
      (await call('DELETE', 'subscriptions', { endpoint: body.endpoint }))
        .statusCode,
    ).toBe(204);
    finish();
    await work;
    expect(
      await prisma.pushDelivery.count({ where: { notificationId: n.id } }),
    ).toBe(0);
    expect(
      await prisma.notification.findUnique({ where: { id: n.id } }),
    ).not.toBeNull();
  });

  it('does not send a malformed delivery to a different user even if its foreign keys are valid', async () => {
    const registration = await call('POST', 'subscriptions', subscription());
    const n = await notifications.create({ ...message(), userId: clinicianId });
    await prisma.pushDelivery.create({
      data: {
        notificationId: n.id,
        pushSubscriptionId: registration.json<{ id: string }>().id,
      },
    });
    await dispatcher.dispatchDue();
    expect(sender).not.toHaveBeenCalled();
    expect(
      await prisma.pushDelivery.findFirst({ where: { notificationId: n.id } }),
    ).toMatchObject({ status: 'FAILED' });
  });
});
