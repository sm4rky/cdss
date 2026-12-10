import 'dotenv/config';
import { Prisma } from '@/generated/prisma/client';
import { randomUUID } from 'node:crypto';
import { UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AssessmentsModule } from '@/assessments/assessments.module';
import { CognitoService } from '@/auth/cognito.service';
import { PrismaService } from '@/prisma/prisma.service';
import {
  executionInclude,
  scoreAssessment,
  validateAnswers,
  type ExecutionModel,
} from '@/assessments/scoring';

type TestResponse = {
  id: string;
  questions: Record<string, unknown>[];
  items: { id: string; score: string; hasFeedback: boolean }[];
  total: number;
};

describe('Assessments and feedback (PostgreSQL)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let model: ExecutionModel;
  const marker = randomUUID();
  let actor: string;
  let reviewer: string;
  let calculatorId: string;
  let otherModelId: string;
  let draftId: string;
  const root = '/api/v1';
  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    payload?: object,
    token = '',
  ) =>
    app.inject({
      method,
      url: root + path,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(payload ? { payload } : {}),
    });
  const execution = () => `/calculators/${calculatorId}/assessments`;
  const body = (value: unknown = true) => ({
    modelVersionId: model.id,
    answers: [{ questionId: model.calculatorVersion.questions[0].id, value }],
  });
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), AssessmentsModule],
    })
      .overrideProvider(CognitoService)
      .useValue({
        verifyAccessToken: (token: string) => {
          if (token === 'invalid') throw new UnauthorizedException();
          return Promise.resolve({ sub: marker + '-' + token });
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
    actor = (
      await prisma.user.create({
        data: { sub: marker + '-clinician', role: 'CLINICIAN' },
      })
    ).id;
    reviewer = (
      await prisma.user.create({
        data: { sub: marker + '-reviewer', role: 'CLINICIAN' },
      })
    ).id;
    await prisma.user.create({ data: { sub: marker + '-public' } });
    const c = await prisma.calculator.create({
      data: {
        name: 'Assessment fixture ' + marker,
        createdBy: actor,
        updatedBy: actor,
      },
    });
    calculatorId = c.id;
    const v = await prisma.calculatorVersion.create({
      data: {
        calculatorId,
        version: 1,
        status: 'READY',
        createdBy: actor,
        updatedBy: actor,
        questions: {
          create: [
            { prompt: 'Yes?', type: 'YES_NO', position: 1 },
            {
              prompt: 'Single',
              type: 'SINGLE_SELECT',
              position: 2,
              options: {
                create: [
                  { label: 'A', position: 1 },
                  { label: 'B', position: 2 },
                ],
              },
            },
            {
              prompt: 'Sum',
              type: 'MULTI_SELECT',
              position: 3,
              options: {
                create: [
                  { label: 'C', position: 1 },
                  { label: 'D', position: 2 },
                ],
              },
            },
            {
              prompt: 'Any',
              type: 'MULTI_SELECT',
              position: 4,
              options: {
                create: [
                  { label: 'E', position: 1 },
                  { label: 'F', position: 2 },
                ],
              },
            },
          ],
        },
        decisionOptions: {
          create: [
            { label: 'Low', position: 1 },
            { label: 'Mid', position: 2 },
            { label: 'High', position: 3 },
          ],
        },
      },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: { options: { orderBy: { position: 'asc' } } },
        },
        decisionOptions: { orderBy: { position: 'asc' } },
      },
    });
    for (let i = 1; i <= 3; i++) {
      const m = await prisma.modelVersion.create({
        data: {
          calculatorVersionId: v.id,
          version: i,
          status: i === 3 ? 'DRAFT' : 'READY',
          source: 'MANUAL',
          createdBy: actor,
          updatedBy: actor,
          questionScoringRules: {
            create: v.questions.map((q, index) => ({
              questionId: q.id,
              weight: '25',
              scoringMethod: (
                [
                  'YES_NO',
                  'SINGLE_OPTION',
                  'SUM_SELECTED',
                  'ANY_SELECTED',
                ] as const
              )[index],
              optionScoringRules: {
                create:
                  index === 1 || index === 2
                    ? q.options.map((o, j) => ({
                        questionOptionId: o.id,
                        weight: j === 0 ? '1' : '3',
                      }))
                    : [],
              },
            })),
          },
          decisionScoringRules: {
            create: v.decisionOptions.map((d, j) => ({
              decisionOptionId: d.id,
              minScore: j === 0 ? '0' : '25',
            })),
          },
        },
        include: executionInclude,
      });
      if (i === 1) model = m;
      else if (i === 2) otherModelId = m.id;
      else draftId = m.id;
    }
    await prisma.calculator.update({
      where: { id: calculatorId },
      data: { publicModelVersionId: model.id },
    });
  });
  afterAll(async () => {
    try {
      if (calculatorId)
        await prisma.$transaction(async (tx) => {
          const scoped = {
            modelVersion: { calculatorVersion: { calculatorId } },
          };
          await tx.feedback.deleteMany({ where: { assessment: scoped } });
          await tx.assessment.deleteMany({ where: scoped });
          await tx.calculator.update({
            where: { id: calculatorId },
            data: { publicModelVersionId: null },
          });
          const mscope = { calculatorVersion: { calculatorId } };
          await tx.modelQuestionOptionScoringRule.deleteMany({
            where: { modelQuestionScoringRule: { modelVersion: mscope } },
          });
          await tx.modelQuestionScoringRule.deleteMany({
            where: { modelVersion: mscope },
          });
          await tx.modelDecisionScoringRule.deleteMany({
            where: { modelVersion: mscope },
          });
          await tx.modelVersion.deleteMany({ where: mscope });
          await tx.questionOption.deleteMany({
            where: { question: { calculatorVersion: { calculatorId } } },
          });
          await tx.question.deleteMany({
            where: { calculatorVersion: { calculatorId } },
          });
          await tx.decisionOption.deleteMany({
            where: { calculatorVersion: { calculatorId } },
          });
          await tx.calculatorVersion.deleteMany({ where: { calculatorId } });
          await tx.calculator.delete({ where: { id: calculatorId } });
          await tx.user.deleteMany({ where: { sub: { startsWith: marker } } });
        });
    } finally {
      await app?.close();
    }
  });
  it('scores every method, skipped/false answers, inclusive and duplicate thresholds', () => {
    const qs = model.calculatorVersion.questions;
    const score = (answers: { questionId: string; value: unknown }[]) =>
      scoreAssessment(model, validateAnswers(model, answers));
    expect(score([]).score.toString()).toBe('0');
    expect(
      score([{ questionId: qs[0].id, value: false }]).score.toString(),
    ).toBe('0');
    expect(score([{ questionId: qs[0].id, value: true }])).toMatchObject({
      decision: { label: 'High' },
    });
    expect(
      score([
        { questionId: qs[1].id, value: qs[1].options[0].id },
      ]).score.toString(),
    ).toBe('8.3333');
    expect(
      score([
        { questionId: qs[2].id, value: [qs[2].options[0].id] },
      ]).score.toString(),
    ).toBe('6.25');
    expect(
      score([
        { questionId: qs[3].id, value: [qs[3].options[0].id] },
      ]).score.toString(),
    ).toBe('25');
    const all = qs.map((q) => ({
      questionId: q.id,
      value:
        q.type === 'YES_NO'
          ? true
          : q.type === 'SINGLE_SELECT'
            ? q.options[1].id
            : q.options.map((o) => o.id),
    }));
    expect(score(all).score.toString()).toBe('100');
    expect(score(all).decision.label).toBe('High');
    const broken = { ...model, questionScoringRules: [] };
    expect(() => scoreAssessment(broken, new Map())).toThrow(
      'Missing question',
    );
    const zero = {
      ...model,
      questionScoringRules: model.questionScoringRules.map((r) => ({
        ...r,
        optionScoringRules: r.optionScoringRules.map((o) => ({
          ...o,
          weight: o.weight.mul(0),
        })),
      })),
    };
    expect(() => scoreAssessment(zero, new Map())).toThrow('denominator');
  });
  it('rounds the total before threshold comparison and rejects unsupported configurations', () => {
    const qs = model.calculatorVersion.questions;
    const rounded = {
      ...model,
      decisionScoringRules: model.decisionScoringRules.map((r, i) => ({
        ...r,
        minScore: new Prisma.Decimal(i ? '8.3333' : '0'),
      })),
    };
    expect(
      scoreAssessment(rounded, new Map([[qs[1].id, qs[1].options[0].id]]))
        .decision.label,
    ).toBe('High');
    const duplicateZero = {
      ...model,
      decisionScoringRules: model.decisionScoringRules.map((r) => ({
        ...r,
        minScore: r.minScore.mul(0),
      })),
    };
    expect(scoreAssessment(duplicateZero, new Map()).decision.label).toBe(
      'High',
    );
    const numeric: ExecutionModel = {
      ...model,
      calculatorVersion: {
        ...model.calculatorVersion,
        questions: qs.map((q, i) => (i === 0 ? { ...q, type: 'NUMBER' } : q)),
      },
    };
    expect(() => scoreAssessment(numeric, new Map())).toThrow('NUMBER');
    const missingDecision = { ...model, decisionScoringRules: [] };
    expect(() => scoreAssessment(missingDecision, new Map())).toThrow(
      'decision rules',
    );
  });
  it('serves display-only form and preview never persists; submit stores exact result', async () => {
    const form = await call(
      'GET',
      `/calculators/${calculatorId}/assessment-form`,
    );
    expect(form.statusCode).toBe(200);
    expect(Object.keys(form.json<TestResponse>().questions[0]).sort()).toEqual([
      'id',
      'options',
      'position',
      'prompt',
      'type',
    ]);
    const count = await prisma.assessment.count({
      where: { modelVersionId: model.id },
    });
    const preview = await call('POST', execution() + '/preview', body());
    expect(preview.statusCode).toBe(200);
    expect(preview.json<TestResponse>()).toMatchObject({
      score: '25',
      decision: { label: 'High' },
    });
    expect(
      await prisma.assessment.count({ where: { modelVersionId: model.id } }),
    ).toBe(count);
    const submit = await call('POST', execution(), body(false), 'public');
    expect(submit.statusCode).toBe(201);
    const saved = await prisma.assessment.findUniqueOrThrow({
      where: { id: submit.json<TestResponse>().id },
      include: { user: true },
    });
    expect(saved.user?.sub).toBe(marker + '-public');
    expect(saved.score.toString()).toBe('0');
    expect(saved.modelVersionId).toBe(model.id);
  });
  it('returns only submitter id/name in history and detail, including anonymous and unnamed users', async () => {
    await prisma.user.update({
      where: { id: actor },
      data: { name: 'Test submitter' },
    });
    const cases = [
      { token: 'clinician', expected: { id: actor, name: 'Test submitter' } },
      {
        token: 'public',
        expected: {
          id: (
            await prisma.user.findUniqueOrThrow({
              where: { sub: marker + '-public' },
            })
          ).id,
          name: null,
        },
      },
      { token: '', expected: null },
    ];
    for (const { token, expected } of cases) {
      const submission = await call('POST', execution(), body(false), token);
      expect(submission.statusCode).toBe(201);
      const id = submission.json<TestResponse>().id;
      const detail = await call(
        'GET',
        '/assessments/' + id,
        undefined,
        'clinician',
      );
      expect(detail.statusCode).toBe(200);
      expect(detail.json<{ user: unknown }>().user).toEqual(expected);
      const list = await call(
        'GET',
        '/assessments?search=' + id,
        undefined,
        'clinician',
      );
      expect(list.statusCode).toBe(200);
      expect(
        list
          .json<{ items: { user: unknown }[] }>()
          .items.map((row) => row.user),
      ).toEqual([expected]);
    }
  });
  it('validates answer scope, types, duplicates and rejects client-owned result/identity', async () => {
    const qs = model.calculatorVersion.questions;
    const invalid = [
      body('false'),
      {
        modelVersionId: model.id,
        answers: [{ questionId: randomUUID(), value: true }],
      },
      {
        modelVersionId: model.id,
        answers: [...body().answers, ...body().answers],
      },
      {
        modelVersionId: model.id,
        answers: [{ questionId: qs[1].id, value: qs[2].options[0].id }],
      },
      {
        modelVersionId: model.id,
        answers: [
          {
            questionId: qs[2].id,
            value: [qs[2].options[0].id, qs[2].options[0].id],
          },
        ],
      },
      { ...body(), score: 100 },
      { ...body(), userId: actor },
      { ...body(), role: 'CLINICIAN' },
      { ...body(), decisionOptionId: randomUUID() },
    ];
    for (const payload of invalid)
      expect(
        (await call('POST', execution() + '/preview', payload)).statusCode,
      ).toBe(400);
    expect(
      (await call('POST', execution(), { modelVersionId: 'bad', answers: [] }))
        .statusCode,
    ).toBe(400);
  });
  it('enforces selected publication, READY status, verified identity and clinician access', async () => {
    expect(
      (await call('POST', execution(), body(), 'invalid')).statusCode,
    ).toBe(401);
    expect(
      (await call('POST', execution(), body(), 'unknown')).json<TestResponse>(),
    ).toMatchObject({ code: 'USER_NOT_INITIALIZED' });
    expect(
      (
        await call('POST', execution() + '/preview', {
          ...body(),
          modelVersionId: otherModelId,
        })
      ).json<TestResponse>(),
    ).toMatchObject({ code: 'MODEL_VERSION_CHANGED' });
    expect(
      (
        await call(
          'POST',
          execution() + '/preview',
          { ...body(), modelVersionId: otherModelId },
          'public',
        )
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call(
          'POST',
          execution() + '/preview',
          { ...body(), modelVersionId: draftId },
          'public',
        )
      ).statusCode,
    ).toBe(409);
    await prisma.calculator.update({
      where: { id: calculatorId },
      data: { publicModelVersionId: otherModelId },
    });
    expect((await call('POST', execution(), body())).statusCode).toBe(409);
    await prisma.calculator.update({
      where: { id: calculatorId },
      data: { publicModelVersionId: model.id },
    });
    for (const path of [
      '/assessments',
      '/assessments/stats',
      '/assessments/' + randomUUID(),
    ]) {
      expect((await call('GET', path)).statusCode).toBe(401);
      expect((await call('GET', path, undefined, 'public')).statusCode).toBe(
        403,
      );
    }
    expect(
      (
        await call(
          'PUT',
          '/assessments/' + randomUUID() + '/feedback/me',
          { decisionOptionId: model.calculatorVersion.decisionOptions[0].id },
          'public',
        )
      ).statusCode,
    ).toBe(403);
  });
  it('upserts only own feedback concurrently, preserves history and aggregates by submission day', async () => {
    const submitted = await call('POST', execution(), body());
    const id = submitted.json<TestResponse>().id;
    await prisma.assessment.update({
      where: { id },
      data: { createdAt: new Date('2026-01-01T23:59:59.999Z') },
    });
    const path = `/assessments/${id}/feedback/me`;
    const decisionOptionId = model.calculatorVersion.decisionOptions[0].id;
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        call('PUT', path, { decisionOptionId }, 'clinician'),
      ),
    );
    expect(responses.map((r) => r.statusCode)).toEqual(Array(5).fill(200));
    expect(
      (await call('PUT', path, { decisionOptionId }, 'reviewer')).statusCode,
    ).toBe(200);
    expect(await prisma.feedback.count({ where: { assessmentId: id } })).toBe(
      2,
    );
    expect(
      (await call('PUT', path, { decisionOptionId: randomUUID() }, 'clinician'))
        .statusCode,
    ).toBe(400);
    const detail = await call(
      'GET',
      `/assessments/${id}`,
      undefined,
      'clinician',
    );
    expect(detail.json<TestResponse>()).toMatchObject({
      score: '25',
      decisionOption: { label: 'High' },
      myFeedback: { reviewerId: actor },
      feedbackSummary: [{ count: 2 }],
    });
    const stats = await call(
      'GET',
      `/assessments/stats?calculatorId=${calculatorId}&from=2026-01-01&to=2026-01-03`,
      undefined,
      'clinician',
    );
    expect(stats.statusCode).toBe(200);
    expect(stats.json<TestResponse>()).toEqual({
      totalSubmitted: 1,
      totalWithFeedback: 1,
      days: [
        { date: '2026-01-01', submitted: 1, withFeedback: 1 },
        { date: '2026-01-02', submitted: 0, withFeedback: 0 },
        { date: '2026-01-03', submitted: 0, withFeedback: 0 },
      ],
    });
    expect(
      (await call('DELETE', path, undefined, 'clinician')).statusCode,
    ).toBe(404);
    const updatedDecisionId = model.calculatorVersion.decisionOptions[1].id;
    expect(
      (
        await call(
          'PUT',
          path,
          { decisionOptionId: updatedDecisionId },
          'clinician',
        )
      ).statusCode,
    ).toBe(200);
    const feedback = await prisma.feedback.findMany({
      where: { assessmentId: id },
    });
    expect(feedback).toHaveLength(2);
    expect(feedback.find((f) => f.reviewerId === actor)?.decisionOptionId).toBe(
      updatedDecisionId,
    );
    expect(
      feedback.find((f) => f.reviewerId === reviewer)?.decisionOptionId,
    ).toBe(decisionOptionId);
    expect(
      (
        await call(
          'GET',
          `/assessments/${randomUUID()}`,
          undefined,
          'clinician',
        )
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await call(
          'DELETE',
          `/assessments/${randomUUID()}/feedback/me`,
          undefined,
          'clinician',
        )
      ).statusCode,
    ).toBe(404);
  });
  it('paginates with stable ties, combines search/filters and validates UTC dates and boolean', async () => {
    const query = `/assessments?calculatorId=${calculatorId}`;
    const list = await call(
      'GET',
      query + '&sortBy=score&pageSize=100',
      undefined,
      'clinician',
    );
    expect(list.statusCode).toBe(200);
    const items = list.json<TestResponse>().items as {
      id: string;
      score: string;
      hasFeedback: boolean;
      feedbackCount: number;
    }[];
    expect(items.every((i) => typeof i.hasFeedback === 'boolean')).toBe(true);
    expect(
      items.every(
        (i) =>
          Number.isInteger(i.feedbackCount) &&
          i.feedbackCount >= 0 &&
          i.hasFeedback === i.feedbackCount > 0,
      ),
    ).toBe(true);
    for (let i = 0; i < items.length; i++)
      expect(
        (
          await call(
            'GET',
            query + `&sortBy=score&pageSize=1&page=${i + 1}`,
            undefined,
            'clinician',
          )
        ).json<TestResponse>().items[0].id,
      ).toBe(items[i].id);
    const noFeedback = await call(
      'GET',
      query + '&hasFeedback=false',
      undefined,
      'clinician',
    );
    expect(
      noFeedback
        .json<TestResponse>()
        .items.every((i: { hasFeedback: boolean }) => !i.hasFeedback),
    ).toBe(true);
    expect(
      (
        await call(
          'GET',
          query + '&search=' + items[0].id,
          undefined,
          'clinician',
        )
      ).json<TestResponse>().total,
    ).toBe(1);
    expect(
      (
        await call(
          'GET',
          query + '&search=' + items[0].id + '&modelVersionId=' + otherModelId,
          undefined,
          'clinician',
        )
      ).json<TestResponse>().total,
    ).toBe(0);
    for (const suffix of [
      'hasFeedback=0',
      'pageSize=101',
      'sortBy=id',
      'sortDirection=no',
      'from=2026-02-30',
      'from=2026-03-01&to=2026-02-01',
    ])
      expect(
        (await call('GET', query + '&' + suffix, undefined, 'clinician'))
          .statusCode,
      ).toBe(400);
  });
});
