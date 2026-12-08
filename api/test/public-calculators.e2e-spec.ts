import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { PrismaService } from '@/prisma/prisma.service';

describe('Public calculators (local PostgreSQL)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let seeded = false;
  const userId = randomUUID();
  const ids: string[] = Array.from({ length: 6 }, () => randomUUID());
  const versionIds = ids.map(() => randomUUID());
  const modelIds = ids.map(() => randomUUID());
  const publishedName = `Public calculator test ${userId}`;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), CalculatorsModule],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      { logger: false },
    );
    app.setGlobalPrefix('api/v1');
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);

    await prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: { id: userId, sub: `calculators-test-${userId}` },
      });
      await tx.calculator.createMany({
        data: ids.map((id) => ({
          id,
          name: publishedName,
          createdBy: userId,
          updatedBy: userId,
        })),
      });
      await tx.calculatorVersion.createMany({
        data: ids.map((calculatorId, index) => ({
          id: versionIds[index],
          calculatorId,
          version: 3,
          status: index === 2 ? 'DRAFT' : 'READY',
          createdBy: userId,
          updatedBy: userId,
        })),
      });
      await tx.modelVersion.createMany({
        data: ids.map((_, index) => ({
          id: modelIds[index],
          calculatorVersionId: versionIds[index],
          version: 1,
          status: index === 3 ? 'DRAFT' : 'READY',
          source: 'MANUAL',
          createdBy: userId,
          updatedBy: userId,
        })),
      });
      // A newer confirmed version must never replace the explicit publication.
      const newer = await tx.calculatorVersion.create({
        data: {
          calculatorId: ids[0],
          version: 4,
          status: 'READY',
          createdBy: userId,
          updatedBy: userId,
        },
      });
      await tx.modelVersion.create({
        data: {
          calculatorVersionId: newer.id,
          version: 1,
          status: 'READY',
          source: 'MANUAL',
          createdBy: userId,
          updatedBy: userId,
        },
      });
      for (const index of [0, 2, 3, 4, 5]) {
        await tx.calculator.update({
          where: { id: ids[index] },
          data: {
            publicModelVersionId: modelIds[index === 4 ? 0 : index],
          },
        });
      }
    });
    seeded = true;
  });

  afterAll(async () => {
    try {
      if (seeded) {
        await prisma.$transaction(async (tx) => {
          await tx.calculator.updateMany({
            where: { id: { in: ids } },
            data: { publicModelVersionId: null },
          });
          await tx.modelVersion.deleteMany({ where: { createdBy: userId } });
          await tx.calculatorVersion.deleteMany({
            where: { createdBy: userId },
          });
          await tx.calculator.deleteMany({ where: { createdBy: userId } });
          await tx.user.deleteMany({ where: { id: userId } });
        });
      }
    } finally {
      await app?.close();
    }
  });

  it('serves only complete READY publications anonymously, with exact fields and stable ordering', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/calculators/public',
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<Array<{ id: string }>>();
    const fixtures = body.filter((item) => ids.includes(item.id));
    expect(fixtures).toEqual(
      [0, 5]
        .sort((a, b) => ids[a].localeCompare(ids[b]))
        .map((index) => ({
          id: ids[index],
          name: publishedName,
          calculatorVersionId: versionIds[index],
          version: 3,
          modelVersionId: modelIds[index],
        })),
    );
  });
});
