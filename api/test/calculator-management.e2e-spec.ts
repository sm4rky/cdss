import 'dotenv/config';
import { ValidationPipe, UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { CalculatorsModule } from '@/calculators/calculators.module';
import { CognitoService } from '@/auth/cognito.service';
import { PrismaService } from '@/prisma/prisma.service';
import type {
  CalculatorResponseDto,
  QuestionnaireResponseDto,
  ModelResponseDto,
} from '@/calculators/management-response.dto';
import type { ScoringDto } from '@/calculators/management.dto';

// Only Cognito is mocked. All lifecycle and concurrency writes use PostgreSQL.
describe('Calculator management (PostgreSQL)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const sub = `management-test-${randomUUID()}`;
  let actor: string;
  let c: string;
  const root = '/api/v1/calculators';
  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    path: string,
    payload?: object,
    token = 'clinician',
  ) =>
    app.inject({
      method,
      url: root + path,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(payload ? { payload } : {}),
    });
  async function ok<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    path: string,
    payload?: object,
  ): Promise<T> {
    const response = await call(method, path, payload);
    expect({
      status: response.statusCode,
      body: response.statusCode >= 400 ? response.json<unknown>() : undefined,
    }).toEqual({
      status: method === 'POST' && !path.endsWith('/confirm') ? 201 : 200,
      body: undefined,
    });
    return response.json<T>();
  }
  const vPath = (v: string) => `/${c}/versions/${v}`;
  const mPath = (v: string, m: string) => `${vPath(v)}/models/${m}`;
  const questionnaire = {
    questions: [
      { prompt: 'Synthetic yes/no?', type: 'YES_NO', position: 1, options: [] },
    ],
    decisionOptions: [
      { label: 'Synthetic low', position: 1 },
      { label: 'Synthetic high', position: 2 },
    ],
  };
  async function version(ready = true) {
    const v = await ok<QuestionnaireResponseDto>('POST', `/${c}/versions`, {});
    await ok('PUT', `${vPath(v.id)}/questionnaire`, questionnaire);
    return ok<QuestionnaireResponseDto>(
      ready ? 'POST' : 'GET',
      vPath(v.id) + (ready ? '/confirm' : ''),
    );
  }
  async function model(v: QuestionnaireResponseDto) {
    return ok<ModelResponseDto>('POST', `${vPath(v.id)}/models`, {});
  }
  function scoring(v: QuestionnaireResponseDto): ScoringDto {
    return {
      questionRules: [
        {
          questionId: v.questions[0].id,
          weight: '100',
          scoringMethod: 'YES_NO',
          optionRules: [],
        },
      ],
      decisionRules: v.decisionOptions.map((d, i) => ({
        decisionOptionId: d.id,
        minScore: i ? '50' : '0',
      })),
    };
  }
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), CalculatorsModule],
    })
      .overrideProvider(CognitoService)
      .useValue({
        verifyAccessToken: (token: string) => {
          if (token === 'invalid') throw new UnauthorizedException();
          return Promise.resolve({
            sub: token === 'clinician' ? sub : `${sub}-${token}`,
          });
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
    actor = (await prisma.user.create({ data: { sub, role: 'CLINICIAN' } })).id;
    await prisma.user.create({ data: { sub: `${sub}-public` } });
  });
  beforeEach(async () => {
    c = (
      await ok<CalculatorResponseDto>('POST', '', {
        name: `Synthetic ${randomUUID()}`,
      })
    ).id;
  });
  afterAll(async () => {
    try {
      if (actor)
        await prisma.$transaction(async (tx) => {
          const cs = { createdBy: actor };
          await tx.feedback.deleteMany({
            where: { assessment: { modelVersion: cs } },
          });
          await tx.assessment.deleteMany({ where: { modelVersion: cs } });
          await tx.calculator.updateMany({
            where: cs,
            data: { publicModelVersionId: null },
          });
          await tx.modelQuestionOptionScoringRule.deleteMany({
            where: { modelQuestionScoringRule: { modelVersion: cs } },
          });
          await tx.modelQuestionScoringRule.deleteMany({
            where: { modelVersion: cs },
          });
          await tx.modelDecisionScoringRule.deleteMany({
            where: { modelVersion: cs },
          });
          await tx.modelVersion.updateMany({
            where: cs,
            data: { parentModelId: null },
          });
          await tx.modelVersion.deleteMany({ where: cs });
          await tx.questionOption.deleteMany({
            where: { question: { calculatorVersion: cs } },
          });
          await tx.question.deleteMany({ where: { calculatorVersion: cs } });
          await tx.decisionOption.deleteMany({
            where: { calculatorVersion: cs },
          });
          await tx.calculatorVersion.deleteMany({ where: cs });
          await tx.calculator.deleteMany({ where: cs });
          await tx.user.deleteMany({
            where: { sub: { in: [sub, `${sub}-public`] } },
          });
        });
    } finally {
      await app?.close();
    }
  });

  it('counts all-time assessments and distinct assessments with feedback in each details scope', async () => {
    const v = await version();
    const m = await model(v);
    const sibling = await model(v);
    const otherVersion = await version();
    const otherModel = await model(otherVersion);
    const empty = { totalSubmitted: 0, totalWithFeedback: 0 };
    expect(
      (await ok<{ assessmentSummary: typeof empty }>('GET', mPath(v.id, m.id)))
        .assessmentSummary,
    ).toEqual(empty);
    const rows = [];
    for (const [mv, qv, date] of [
      [m, v, '2020-01-01'],
      [m, v, '2026-12-01'],
      [sibling, v, '2024-02-01'],
      [otherModel, otherVersion, '2025-03-01'],
    ] as const) {
      rows.push(
        await prisma.assessment.create({
          data: {
            modelVersionId: mv.id,
            answers: [],
            score: '0',
            decisionOptionId: qv.decisionOptions[0].id,
            createdAt: new Date(date),
          },
        }),
      );
    }
    const reviewer = await prisma.user.findUniqueOrThrow({
      where: { sub: `${sub}-public` },
    });
    await prisma.feedback.createMany({
      data: [
        {
          assessmentId: rows[0].id,
          reviewerId: actor,
          decisionOptionId: v.decisionOptions[0].id,
        },
        {
          assessmentId: rows[0].id,
          reviewerId: reviewer.id,
          decisionOptionId: v.decisionOptions[0].id,
        },
        {
          assessmentId: rows[2].id,
          reviewerId: actor,
          decisionOptionId: v.decisionOptions[0].id,
        },
      ],
    });
    for (const [path, expected] of [
      [`/${c}`, { totalSubmitted: 4, totalWithFeedback: 2 }],
      [vPath(v.id), { totalSubmitted: 3, totalWithFeedback: 2 }],
      [mPath(v.id, m.id), { totalSubmitted: 2, totalWithFeedback: 1 }],
      [vPath(otherVersion.id), { totalSubmitted: 1, totalWithFeedback: 0 }],
    ] as const) {
      expect(
        (await ok<{ assessmentSummary: typeof empty }>('GET', path))
          .assessmentSummary,
      ).toEqual(expected);
    }
    expect((await call('GET', mPath(v.id, otherModel.id))).statusCode).toBe(
      404,
    );
  });

  it('creates, saves, confirms, publishes, lists publicly, and unpublishes with audit', async () => {
    const v = await version();
    const m = await model(v);
    const saved = await ok<ModelResponseDto>(
      'PUT',
      `${mPath(v.id, m.id)}/scoring`,
      scoring(v),
    );
    expect(saved.questionRules[0].weight).toBe('100');
    expect(saved.decisionRules.map((r) => r.minScore)).toEqual(['0', '50']);
    expect(saved.updatedBy).toBe(actor);
    expect(
      (await call('PUT', `/${c}/publication`, { modelVersionId: m.id }))
        .statusCode,
    ).toBe(409);
    const confirmed = await ok<ModelResponseDto>(
      'POST',
      `${mPath(v.id, m.id)}/confirm`,
    );
    expect(await ok('POST', `${mPath(v.id, m.id)}/confirm`)).toEqual(confirmed);
    const pub = await ok<CalculatorResponseDto>('PUT', `/${c}/publication`, {
      modelVersionId: m.id,
    });
    expect(pub.publication).toMatchObject({
      modelVersionId: m.id,
      calculatorVersionId: v.id,
      version: 1,
    });
    const publicRows = (await call('GET', '/public', undefined, '')).json<
      { id: string }[]
    >();
    expect(publicRows).toContainEqual({
      id: c,
      name: pub.name,
      calculatorVersionId: v.id,
      version: 1,
      modelVersionId: m.id,
    });
    await ok('PATCH', `/${c}`, { name: 'Synthetic renamed' });
    expect(
      (
        await ok<{ items: CalculatorResponseDto[] }>('GET', '?pageSize=100')
      ).items.find((r) => r.id === c)?.name,
    ).toBe('Synthetic renamed');
    expect(
      (await ok<CalculatorResponseDto>('GET', `/${c}`)).versions,
    ).toHaveLength(1);
    expect(
      (
        await ok<CalculatorResponseDto>('PUT', `/${c}/publication`, {
          modelVersionId: null,
        })
      ).publication,
    ).toBeNull();
    expect(
      (await call('GET', '/public', undefined, ''))
        .json<{ id: string }[]>()
        .some((r: { id: string }) => r.id === c),
    ).toBe(false);
  });
  it('guards every management endpoint, including GET, with verified token and database role', async () => {
    const paths: ['GET' | 'POST' | 'PUT' | 'PATCH', string][] = [
      ['GET', ''],
      ['POST', ''],
      ['GET', `/${c}`],
      ['PATCH', `/${c}`],
      ['POST', `/${c}/versions`],
      ['GET', vPath(randomUUID())],
      ['PUT', vPath(randomUUID()) + '/questionnaire'],
      ['POST', vPath(randomUUID()) + '/confirm'],
      ['POST', vPath(randomUUID()) + '/models'],
      ['GET', mPath(randomUUID(), randomUUID())],
      ['PUT', mPath(randomUUID(), randomUUID()) + '/scoring'],
      ['POST', mPath(randomUUID(), randomUUID()) + '/confirm'],
      ['PUT', `/${c}/publication`],
    ];
    for (const [method, path] of paths) {
      for (const token of ['', 'invalid'])
        expect((await call(method, path, {}, token)).statusCode).toBe(401);
      for (const token of ['public', 'unregistered'])
        expect((await call(method, path, {}, token)).statusCode).toBe(403);
    }
  });
  it('validates UUIDs, blank names, nested enums, missing publication, decimal ranges and scales', async () => {
    expect((await call('POST', '', { name: '  ' })).statusCode).toBe(400);
    expect((await call('GET', '/bad-id')).statusCode).toBe(400);
    expect((await call('PUT', `/${c}/publication`, {})).statusCode).toBe(400);
    expect(
      (await call('POST', `/${c}/versions`, { sourceVersionId: null }))
        .statusCode,
    ).toBe(400);
    const v = await version();
    const m = await model(v);
    for (const weight of ['100.001', '101', '-1', 'NaN', 'Infinity', 100]) {
      const body = scoring(v);
      body.questionRules[0].weight = weight as string;
      expect(
        (await call('PUT', `${mPath(v.id, m.id)}/scoring`, body)).statusCode,
      ).toBe(400);
    }
    const draft = await ok<QuestionnaireResponseDto>(
      'POST',
      `/${c}/versions`,
      {},
    );
    expect(
      (
        await call('PUT', `${vPath(draft.id)}/questionnaire`, {
          ...questionnaire,
          questions: [{ ...questionnaire.questions[0], type: 'INVALID' }],
        })
      ).statusCode,
    ).toBe(400);
  });
  it('saves incomplete drafts, rejects invalid confirmation, and preserves existing row IDs', async () => {
    const v = await ok<QuestionnaireResponseDto>('POST', `/${c}/versions`, {});
    await ok('PUT', `${vPath(v.id)}/questionnaire`, {
      questions: [],
      decisionOptions: [],
    });
    expect((await call('POST', `${vPath(v.id)}/confirm`)).statusCode).toBe(400);
    const saved = await ok<QuestionnaireResponseDto>(
      'PUT',
      `${vPath(v.id)}/questionnaire`,
      questionnaire,
    );
    const edited = await ok<QuestionnaireResponseDto>(
      'PUT',
      `${vPath(v.id)}/questionnaire`,
      {
        questions: saved.questions.map((q) => ({
          id: q.id,
          prompt: 'Edited',
          type: q.type,
          position: 1,
          options: [],
        })),
        decisionOptions: saved.decisionOptions.map((d, i) => ({
          id: d.id,
          label: d.label,
          position: 2 - i,
        })),
      },
    );
    expect(edited.questions[0].id).toBe(saved.questions[0].id);
    expect(edited.decisionOptions.map((d) => d.id)).toEqual(
      saved.decisionOptions.map((d) => d.id).reverse(),
    );
    await ok('POST', `${vPath(v.id)}/confirm`);
    const m = await model(edited);
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, {
      questionRules: [],
      decisionRules: [],
    });
    expect(
      (await call('POST', `${mPath(v.id, m.id)}/confirm`)).statusCode,
    ).toBe(400);
  });
  it('rejects foreign URL scopes and IDs, duplicate rules and duplicates in questionnaire', async () => {
    const v = await version();
    const m = await model(v);
    const other = await version();
    const alienC = (
      await ok<CalculatorResponseDto>('POST', '', {
        name: 'Synthetic other calculator',
      })
    ).id;
    expect(
      (await call('PUT', `/${alienC}/publication`, { modelVersionId: m.id }))
        .statusCode,
    ).toBe(404);
    expect(
      (await call('POST', `/${alienC}/versions`, { sourceVersionId: v.id }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await call('POST', `${vPath(other.id)}/models`, {
          sourceModelVersionId: m.id,
        })
      ).statusCode,
    ).toBe(404);
    expect((await call('GET', `/${alienC}/versions/${v.id}`)).statusCode).toBe(
      404,
    );
    expect(
      (await call('GET', `${vPath(other.id)}/models/${m.id}`)).statusCode,
    ).toBe(404);
    expect(
      (await call('PUT', `/${alienC}/publication`, { modelVersionId: m.id }))
        .statusCode,
    ).toBe(404);
    expect(
      (await call('POST', `/${c}/versions`, { sourceVersionId: randomUUID() }))
        .statusCode,
    ).toBe(404);
    const body = scoring(v);
    body.questionRules[0].questionId = other.questions[0].id;
    expect(
      (await call('PUT', `${mPath(v.id, m.id)}/scoring`, body)).statusCode,
    ).toBe(400);
    const duplicate = scoring(v);
    duplicate.questionRules.push(duplicate.questionRules[0]);
    expect(
      (await call('PUT', `${mPath(v.id, m.id)}/scoring`, duplicate)).statusCode,
    ).toBe(400);
    const foreignDecision = scoring(v);
    foreignDecision.decisionRules[0].decisionOptionId =
      other.decisionOptions[0].id;
    expect(
      (await call('PUT', `${mPath(v.id, m.id)}/scoring`, foreignDecision))
        .statusCode,
    ).toBe(400);
    const d = await version(false);
    const q = { id: d.questions[0].id, ...questionnaire.questions[0] };
    expect(
      (
        await call('PUT', `${vPath(d.id)}/questionnaire`, {
          questions: [q, q],
          decisionOptions: [],
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await call('PUT', `${vPath(d.id)}/questionnaire`, {
          questions: [{ ...q, id: v.questions[0].id }],
          decisionOptions: [],
        })
      ).statusCode,
    ).toBe(400);
  });
  it('validates exact totals, ordered thresholds, and immutable READY content', async () => {
    const v = await version();
    const m = await model(v);
    for (const [weight, thresholds] of [
      ['99.99', ['0', '50']],
      ['100', ['1', '50']],
    ] as const) {
      const body = scoring(v);
      body.questionRules[0].weight = weight;
      body.decisionRules.forEach((r, i) => {
        r.minScore = thresholds[i];
      });
      await ok('PUT', `${mPath(v.id, m.id)}/scoring`, body);
      expect(
        (await call('POST', `${mPath(v.id, m.id)}/confirm`)).statusCode,
      ).toBe(400);
    }
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v));
    await ok('POST', `${mPath(v.id, m.id)}/confirm`);
    expect(
      (await call('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v)))
        .statusCode,
    ).toBe(409);
    expect(
      (await call('PUT', `${vPath(v.id)}/questionnaire`, questionnaire))
        .statusCode,
    ).toBe(409);
    expect(await ok('GET', vPath(v.id))).toMatchObject(
      await ok<QuestionnaireResponseDto>('POST', `${vPath(v.id)}/confirm`),
    );
  });
  it('confirms tied thresholds at 0, an interior score, and 100; rejects decreasing thresholds', async () => {
    const draft = await version(false);
    await ok('PUT', `${vPath(draft.id)}/questionnaire`, {
      questions: questionnaire.questions,
      decisionOptions: Array.from({ length: 6 }, (_, i) => ({
        label: `Decision ${i + 1}`,
        position: i + 1,
      })),
    });
    const v = await ok<QuestionnaireResponseDto>(
      'POST',
      `${vPath(draft.id)}/confirm`,
    );
    for (const thresholds of [
      ['0', '35', '35', '35', '35', '100'],
      ['0', '0', '0', '0', '0', '0'],
      ['0', '100', '100', '100', '100', '100'],
    ]) {
      const m = await model(v);
      const body = scoring(v);
      body.decisionRules.forEach((rule, i) => {
        rule.minScore = thresholds[i];
      });
      await ok('PUT', `${mPath(v.id, m.id)}/scoring`, body);
      const confirmed = await ok<ModelResponseDto>(
        'POST',
        `${mPath(v.id, m.id)}/confirm`,
      );
      expect(confirmed.status).toBe('READY');
    }
    const m = await model(v);
    const body = scoring(v);
    body.decisionRules.forEach((rule, i) => {
      rule.minScore = ['0', '35', '34.9999', '50', '70', '100'][i];
    });
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, body);
    expect(
      (await call('POST', `${mPath(v.id, m.id)}/confirm`)).statusCode,
    ).toBe(400);
  });
  it('clones structure with new UUIDs and copies MANUAL scoring with lineage', async () => {
    const v = await version();
    const m = await model(v);
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v));
    expect(
      (
        await call('POST', `${vPath(v.id)}/models`, {
          sourceModelVersionId: m.id,
        })
      ).statusCode,
    ).toBe(409);
    await ok('POST', `${mPath(v.id, m.id)}/confirm`);
    const clonedModel = await ok<ModelResponseDto>(
      'POST',
      `${vPath(v.id)}/models`,
      { sourceModelVersionId: m.id },
    );
    expect(clonedModel).toMatchObject({
      parentModelId: m.id,
      status: 'DRAFT',
      source: 'MANUAL',
      version: 2,
    });
    expect(clonedModel.questionRules).toEqual(
      (await ok<ModelResponseDto>('GET', mPath(v.id, m.id))).questionRules,
    );
    const clone = await ok<QuestionnaireResponseDto>('POST', `/${c}/versions`, {
      sourceVersionId: v.id,
    });
    expect(clone.questions[0].id).not.toBe(v.questions[0].id);
    expect(clone.decisionOptions[0].id).not.toBe(v.decisionOptions[0].id);
    expect(clone.modelVersions).toEqual([]);
    expect(
      (await call('POST', `${vPath(clone.id)}/models`, {})).statusCode,
    ).toBe(409);
  });
  it('duplicates READY training sources into editable MANUAL drafts with scoring and lineage', async () => {
    const v = await version();
    for (const source of ['TRAINING', 'TRAINING_EDITED'] as const) {
      const m = await model(v);
      await ok('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v));
      await ok('POST', `${mPath(v.id, m.id)}/confirm`);
      await prisma.modelVersion.update({
        where: { id: m.id },
        data: { source },
      });
      const original = await ok<ModelResponseDto>('GET', mPath(v.id, m.id));
      const duplicate = await ok<ModelResponseDto>(
        'POST',
        `${vPath(v.id)}/models`,
        { sourceModelVersionId: m.id },
      );
      expect(duplicate).toMatchObject({
        status: 'DRAFT',
        source: 'MANUAL',
        parentModelId: m.id,
        trainingRunId: null,
      });
      expect(duplicate.questionRules).toEqual(original.questionRules);
      expect(duplicate.decisionRules).toEqual(original.decisionRules);
      await ok('PUT', `${mPath(v.id, duplicate.id)}/scoring`, scoring(v));
    }
  });
  it('allocates sequential versions under simultaneous PostgreSQL requests', async () => {
    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        ok<QuestionnaireResponseDto>('POST', `/${c}/versions`, {}),
      ),
    );
    expect(responses.map((r) => r.version).sort()).toEqual([1, 2, 3, 4]);
    const v = await version();
    const models = await Promise.all(Array.from({ length: 4 }, () => model(v)));
    expect(models.map((r) => r.version).sort()).toEqual([1, 2, 3, 4]);
  });
  it('serializes save against questionnaire/model confirmation without overwriting READY', async () => {
    let v = await version(false);
    const [save, confirm] = await Promise.all([
      call('PUT', `${vPath(v.id)}/questionnaire`, questionnaire),
      call('POST', `${vPath(v.id)}/confirm`),
    ]);
    expect([200, 409]).toContain(save.statusCode);
    expect(confirm.statusCode).toBe(200);
    v = await ok<QuestionnaireResponseDto>('GET', vPath(v.id));
    expect(v.status).toBe('READY');
    const m = await model(v);
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v));
    const [s, f] = await Promise.all([
      call('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v)),
      call('POST', `${mPath(v.id, m.id)}/confirm`),
    ]);
    expect([200, 409]).toContain(s.statusCode);
    expect(f.statusCode).toBe(200);
    expect((await ok<ModelResponseDto>('GET', mPath(v.id, m.id))).status).toBe(
      'READY',
    );
    expect(
      (await call('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v)))
        .statusCode,
    ).toBe(409);
  });
  it('checks selection denominators, type compatibility, NUMBER, positions, and option scope', async () => {
    const v = await ok<QuestionnaireResponseDto>('POST', `/${c}/versions`, {});
    const selection = {
      questions: [
        {
          prompt: 'Synthetic selection',
          type: 'SINGLE_SELECT',
          position: 1,
          options: [
            { label: 'A', position: 1 },
            { label: 'B', position: 2 },
          ],
        },
      ],
      decisionOptions: [{ label: 'Result', position: 1 }],
    };
    await ok('PUT', `${vPath(v.id)}/questionnaire`, {
      ...selection,
      questions: [{ ...selection.questions[0], position: 2 }],
    });
    expect((await call('POST', `${vPath(v.id)}/confirm`)).statusCode).toBe(400);
    const saved = await ok<QuestionnaireResponseDto>(
      'PUT',
      `${vPath(v.id)}/questionnaire`,
      selection,
    );
    await ok('POST', `${vPath(v.id)}/confirm`);
    const m = await model(saved);
    const body: ScoringDto = {
      questionRules: [
        {
          questionId: saved.questions[0].id,
          weight: '100',
          scoringMethod: 'SINGLE_OPTION',
          optionRules: saved.questions[0].options.map((o) => ({
            questionOptionId: o.id,
            weight: '0',
          })),
        },
      ],
      decisionRules: [
        { decisionOptionId: saved.decisionOptions[0].id, minScore: '0' },
      ],
    };
    for (const weight of ['0.0000001', '1000000000000', '-1']) {
      body.questionRules[0].optionRules[0].weight = weight;
      expect(
        (await call('PUT', `${mPath(v.id, m.id)}/scoring`, body)).statusCode,
      ).toBe(400);
    }
    body.questionRules[0].optionRules[0].weight = '0';
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, body);
    expect(
      (await call('POST', `${mPath(v.id, m.id)}/confirm`)).statusCode,
    ).toBe(400);
    body.questionRules[0].optionRules[0].weight = '1.123456';
    body.questionRules[0].scoringMethod = 'YES_NO';
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, body);
    expect(
      (await call('POST', `${mPath(v.id, m.id)}/confirm`)).statusCode,
    ).toBe(400);
    body.questionRules[0].scoringMethod = 'SINGLE_OPTION';
    const optionId = body.questionRules[0].optionRules[0].questionOptionId;
    body.questionRules[0].optionRules[0].questionOptionId = randomUUID();
    expect(
      (await call('PUT', `${mPath(v.id, m.id)}/scoring`, body)).statusCode,
    ).toBe(400);
    body.questionRules[0].optionRules[0].questionOptionId = optionId;
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, body);
    await ok('POST', `${mPath(v.id, m.id)}/confirm`);
    const clone = await ok<QuestionnaireResponseDto>('POST', `/${c}/versions`, {
      sourceVersionId: v.id,
    });
    expect(clone.questions[0].options[0].id).not.toBe(
      saved.questions[0].options[0].id,
    );
    // Remove a question together with its options: FK order must be respected.
    await ok('PUT', `${vPath(clone.id)}/questionnaire`, {
      questions: [],
      decisionOptions: [],
    });
    const numeric = await ok<QuestionnaireResponseDto>(
      'PUT',
      `${vPath(clone.id)}/questionnaire`,
      {
        ...questionnaire,
        questions: [
          {
            prompt: 'Synthetic number',
            type: 'NUMBER',
            position: 1,
            options: [],
          },
        ],
      },
    );
    await ok('POST', `${vPath(clone.id)}/confirm`);
    const nm = await model(numeric);
    await ok('PUT', `${mPath(numeric.id, nm.id)}/scoring`, scoring(numeric));
    const rejected = await call('POST', `${mPath(numeric.id, nm.id)}/confirm`);
    expect(rejected.statusCode).toBe(400);
    expect(rejected.body).toContain('NUMBER');
  });

  it('supports SUM_SELECTED and ANY_SELECTED using their documented option rules', async () => {
    const v = await ok<QuestionnaireResponseDto>('POST', `/${c}/versions`, {});
    const saved = await ok<QuestionnaireResponseDto>(
      'PUT',
      `${vPath(v.id)}/questionnaire`,
      {
        ...questionnaire,
        questions: [
          {
            prompt: 'Synthetic multi',
            type: 'MULTI_SELECT',
            position: 1,
            options: [
              { label: 'A', position: 1 },
              { label: 'B', position: 2 },
            ],
          },
        ],
      },
    );
    await ok('POST', `${vPath(v.id)}/confirm`);
    for (const method of ['SUM_SELECTED', 'ANY_SELECTED'] as const) {
      const m = await model(saved);
      const body = scoring(saved);
      body.questionRules[0].scoringMethod = method;
      body.questionRules[0].optionRules =
        method === 'SUM_SELECTED'
          ? saved.questions[0].options.map((o) => ({
              questionOptionId: o.id,
              weight: '0.25',
            }))
          : [];
      await ok('PUT', `${mPath(v.id, m.id)}/scoring`, body);
      expect(
        (await ok<ModelResponseDto>('POST', `${mPath(v.id, m.id)}/confirm`))
          .status,
      ).toBe('READY');
    }
  });
  it('paginates calculators and returns all scoped questionnaire versions', async () => {
    for (let i = 0; i < 3; i++) await ok('POST', `/${c}/versions`, {});
    const detail = await ok<CalculatorResponseDto>('GET', `/${c}`);
    expect(detail.versions?.map((v) => v.version)).toEqual([1, 2, 3]);
    const empty = await ok<CalculatorResponseDto>('POST', '', {
      name: 'Synthetic empty',
    });
    expect(
      (await ok<CalculatorResponseDto>('GET', `/${empty.id}`)).versions,
    ).toEqual([]);
    expect((await call('GET', `/${randomUUID()}`)).statusCode).toBe(404);
    expect((await call('GET', `/${c}/versions`)).statusCode).toBe(404);
    for (const query of [
      'page=0',
      'page=1.5',
      'page=bad',
      'pageSize=101',
      'pageSize=0',
    ]) {
      expect((await call('GET', '?' + query)).statusCode).toBe(400);
    }
    const page = await ok<{
      items: unknown[];
      page: number;
      pageSize: number;
      total: number;
    }>('GET', '?page=1&pageSize=1');
    expect(page.items).toHaveLength(1);
    expect(page.page).toBe(1);
    expect(page.pageSize).toBe(1);
    expect(page.total).toBeGreaterThan(0);
  });
  it('searches names and counts publications independently of tab and page', async () => {
    const marker = `CountFixture-${randomUUID()}`;
    await ok('PATCH', `/${c}`, { name: `${marker} Alpha` });
    const other = await ok<CalculatorResponseDto>('POST', '', {
      name: `${marker} Beta`,
    });
    const v = await version();
    const m = await model(v);
    await ok('PUT', `${mPath(v.id, m.id)}/scoring`, scoring(v));
    await ok('POST', `${mPath(v.id, m.id)}/confirm`);
    await ok('PUT', `/${c}/publication`, { modelVersionId: m.id });
    type Page = {
      items: CalculatorResponseDto[];
      total: number;
      counts: { all: number; published: number; unpublished: number };
    };
    const query = `?search=${encodeURIComponent('  ' + marker.toLowerCase() + '  ')}&pageSize=1`;
    const all = await ok<Page>('GET', query);
    expect(all.total).toBe(2);
    expect(all.counts).toEqual({ all: 2, published: 1, unpublished: 1 });
    expect((await ok<Page>('GET', query + '&page=2')).items[0].id).toBe(
      other.id,
    );
    for (const filter of ['published', 'unpublished']) {
      const result = await ok<Page>('GET', query + '&publication=' + filter);
      expect(result.counts).toEqual(all.counts);
      expect(result.total).toBe(1);
      expect(result.items[0].id).toBe(filter === 'published' ? c : other.id);
    }
    const empty = await ok<Page>('GET', '?search=' + randomUUID());
    expect(empty.items).toEqual([]);
    expect(empty.counts).toEqual({ all: 0, published: 0, unpublished: 0 });
    await ok('PUT', `/${c}/publication`, { modelVersionId: null });
    expect((await ok<Page>('GET', query)).counts.published).toBe(0);
    for (const suffix of ['100%', 'under_score', 'back\\slash']) {
      await ok('PATCH', `/${c}`, { name: `${marker} ${suffix}` });
      expect(
        (
          await ok<Page>(
            'GET',
            '?search=' + encodeURIComponent(marker + ' ' + suffix),
          )
        ).total,
      ).toBe(1);
    }
    expect((await call('GET', '?publication=invalid')).statusCode).toBe(400);
    expect((await call('GET', '?search=' + 'a'.repeat(201))).statusCode).toBe(
      400,
    );
  });
  it('sorts names and update timestamps in both directions with stable pagination', async () => {
    const marker = `SortFixture-${randomUUID()}`;
    await ok('PATCH', `/${c}`, { name: `${marker} Alpha` });
    const other = await ok<CalculatorResponseDto>('POST', '', {
      name: `${marker} Beta`,
    });
    await prisma.calculator.update({
      where: { id: c },
      data: { updatedAt: new Date('2026-01-02T00:00:00Z') },
    });
    await prisma.calculator.update({
      where: { id: other.id },
      data: { updatedAt: new Date('2026-01-01T00:00:00Z') },
    });
    type Page = { items: { id: string }[]; counts: { all: number } };
    const query = `?search=${marker}`;
    for (const [sortBy, sortOrder, expected] of [
      ['name', 'asc', [c, other.id]],
      ['name', 'desc', [other.id, c]],
      ['updatedAt', 'asc', [other.id, c]],
      ['updatedAt', 'desc', [c, other.id]],
    ] as const) {
      const result = await ok<Page>(
        'GET',
        query + `&sortBy=${sortBy}&sortOrder=${sortOrder}`,
      );
      expect(result.items.map((x) => x.id)).toEqual(expected);
      expect(result.counts.all).toBe(2);
    }
    await prisma.calculator.update({
      where: { id: other.id },
      data: { updatedAt: new Date('2026-01-02T00:00:00Z') },
    });
    const ids = [c, other.id].sort();
    for (const page of [1, 2])
      expect(
        (
          await ok<Page>(
            'GET',
            query + `&sortBy=updatedAt&sortOrder=desc&pageSize=1&page=${page}`,
          )
        ).items[0].id,
      ).toBe(ids[page - 1]);
    expect((await call('GET', '?sortBy=invalid')).statusCode).toBe(400);
    expect((await call('GET', '?sortOrder=invalid')).statusCode).toBe(400);
  });
});
