import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { CacheService } from '@/cache/cache.service';
import {
  assessmentFormKey,
  assessmentStatsKey,
  ASSESSMENT_STATS_CACHE_TTL_MS,
  ASSESSMENT_FORM_CACHE_TTL_MS,
} from '@/cache/cache.keys';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import {
  ExecuteAssessmentDto,
  HistoryQueryDto,
  StatsQueryDto,
} from '@/assessments/assessment.dto';
import {
  executionInclude,
  scoreAssessment,
  validateAnswers,
} from '@/assessments/scoring';
const summarySelect = {
  id: true,
  user: { select: { id: true, name: true } },
  createdAt: true,
  score: true,
  decisionOption: { select: { id: true, label: true } },
  modelVersion: {
    select: {
      id: true,
      version: true,
      calculatorVersion: {
        select: {
          id: true,
          version: true,
          calculator: { select: { id: true, name: true } },
        },
      },
    },
  },
  _count: { select: { feedback: true } },
} satisfies Prisma.AssessmentSelect;
export function dateRange(query: { from?: string; to?: string }) {
  const parse = (value: string) => {
    const date = new Date(value + 'T00:00:00.000Z');
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    )
      throw new BadRequestException('Invalid calendar date.');
    return date;
  };
  const from = query.from ? parse(query.from) : undefined;
  const to = query.to ? parse(query.to) : undefined;
  if (from && to && from > to)
    throw new BadRequestException('from must be on or before to.');
  return { from, until: to ? new Date(to.getTime() + 86400000) : undefined };
}
@Injectable()
export class AssessmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}
  private async actor(sub?: string) {
    if (!sub) return undefined;
    const user = await this.prisma.user.findUnique({
      where: { sub },
      select: { id: true },
    });
    if (!user)
      throw new ConflictException({
        code: 'USER_NOT_INITIALIZED',
        message: 'Complete /api/v1/auth/ensure before retrying.',
      });
    return user.id;
  }
  private async publication(
    tx: Prisma.TransactionClient,
    calculatorId: string,
    modelId: string | undefined,
    authenticated: boolean,
  ) {
    // SHARE conflicts with publication UPDATE, keeping the selected public pointer
    // stable until a submit commits. All inputs remain bound parameters.
    await tx.$queryRaw`SELECT id FROM calculators WHERE id = ${calculatorId}::uuid FOR SHARE`;
    const calculator = await tx.calculator.findUnique({
      where: { id: calculatorId },
    });
    if (!calculator) throw new NotFoundException('Calculator not found.');
    if (
      !authenticated &&
      modelId &&
      modelId !== calculator.publicModelVersionId
    )
      throw new ConflictException({
        code: 'MODEL_VERSION_CHANGED',
        message: 'Reload the assessment form.',
      });
    const id = modelId ?? calculator.publicModelVersionId;
    if (!id) throw new NotFoundException('No public model.');
    return { calculator, id };
  }
  private validateModel(
    model: { status: string; calculatorVersion: { status: string } } | null,
  ): asserts model is {
    status: string;
    calculatorVersion: { status: string };
  } {
    if (!model) throw new NotFoundException('Model not found in calculator.');
    if (model.status !== 'READY' || model.calculatorVersion.status !== 'READY')
      throw new ConflictException('Model and questionnaire must be READY.');
  }
  private async model(
    tx: Prisma.TransactionClient,
    calculatorId: string,
    modelId: string | undefined,
    authenticated: boolean,
  ) {
    const { id } = await this.publication(
      tx,
      calculatorId,
      modelId,
      authenticated,
    );
    const model = await tx.modelVersion.findFirst({
      where: { id, calculatorVersion: { calculatorId } },
      include: executionInclude,
    });
    this.validateModel(model);
    return model;
  }
  async form(calculatorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { calculator, id } = await this.publication(
        tx,
        calculatorId,
        undefined,
        false,
      );
      const m = await tx.modelVersion.findFirst({
        where: { id, calculatorVersion: { calculatorId } },
        select: {
          id: true,
          status: true,
          calculatorVersionId: true,
          calculatorVersion: { select: { status: true } },
        },
      });
      this.validateModel(m);
      const questions = await this.cache.getOrSet(
        assessmentFormKey(calculatorId, m.calculatorVersionId, m.id),
        () =>
          tx.question.findMany({
            where: { calculatorVersionId: m.calculatorVersionId },
            orderBy: { position: 'asc' },
            select: {
              id: true,
              prompt: true,
              type: true,
              position: true,
              options: {
                orderBy: { position: 'asc' },
                select: { id: true, label: true, position: true },
              },
            },
          }),
        ASSESSMENT_FORM_CACHE_TTL_MS,
      );
      return {
        calculatorId,
        calculatorName: calculator.name,
        calculatorVersionId: m.calculatorVersionId,
        modelVersionId: m.id,
        questions,
      };
    });
  }
  async execute(
    calculatorId: string,
    body: ExecuteAssessmentDto,
    submit: boolean,
    sub?: string,
  ) {
    const userId = await this.actor(sub);
    return this.prisma.$transaction(async (tx) => {
      const m = await this.model(tx, calculatorId, body.modelVersionId, !!sub);
      const answers = validateAnswers(m, body.answers);
      const { score, decision } = scoreAssessment(m, answers);
      const result = {
        calculatorId,
        calculatorVersionId: m.calculatorVersionId,
        modelVersionId: m.id,
        score: score.toString(),
        decision,
      };
      if (!submit) return result;
      const row = await tx.assessment.create({
        data: {
          modelVersionId: m.id,
          userId,
          answers: body.answers.map((a) => ({
            questionId: a.questionId,
            value: answers.get(a.questionId)!,
          })),
          score,
          decisionOptionId: decision.id,
        },
      });
      return { ...result, id: row.id, createdAt: row.createdAt };
    });
  }
  private where(q: StatsQueryDto): Prisma.AssessmentWhereInput {
    const { from, until } = dateRange(q);
    return {
      modelVersionId: q.modelVersionId,
      modelVersion: {
        calculatorVersionId: q.calculatorVersionId,
        calculatorVersion: { calculatorId: q.calculatorId },
      },
      createdAt: { gte: from, lt: until },
    };
  }
  async history(q: HistoryQueryDto) {
    const where: Prisma.AssessmentWhereInput = {
      ...this.where(q),
      decisionOptionId: q.decisionOptionId,
      ...(q.hasFeedback === undefined
        ? {}
        : { feedback: q.hasFeedback === 'true' ? { some: {} } : { none: {} } }),
    };
    const search = q.search?.trim();
    if (search) {
      const escaped = search.replace(/[\\%_]/g, '\\$&');
      where.AND = isUUID(search)
        ? { id: search }
        : {
            modelVersion: {
              calculatorVersion: {
                calculator: {
                  name: { contains: escaped, mode: 'insensitive' },
                },
              },
            },
          };
    }
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.assessment.findMany({
          where,
          select: summarySelect,
          orderBy: [{ [q.sortBy]: q.sortDirection }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        this.prisma.assessment.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map(({ _count, score, ...row }) => ({
        ...row,
        score: score.toString(),
        hasFeedback: _count.feedback > 0,
        feedbackCount: _count.feedback,
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
      totalPages: Math.ceil(total / q.pageSize),
    };
  }
  async detail(id: string, reviewerId: string) {
    const row = await this.prisma.assessment.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true } },
        modelVersion: {
          select: {
            id: true,
            version: true,
            calculatorVersion: {
              select: {
                id: true,
                version: true,
                calculator: { select: { id: true, name: true } },
                questions: {
                  orderBy: { position: 'asc' },
                  include: { options: { orderBy: { position: 'asc' } } },
                },
                decisionOptions: { orderBy: { position: 'asc' } },
              },
            },
          },
        },
        decisionOption: { select: { id: true, label: true } },
      },
    });
    if (!row) throw new NotFoundException('Assessment not found.');
    const [groups, myFeedback] = await Promise.all([
      this.prisma.feedback.groupBy({
        by: ['decisionOptionId'],
        where: { assessmentId: id },
        _count: { _all: true },
      }),
      this.prisma.feedback.findUnique({
        where: { assessmentId_reviewerId: { assessmentId: id, reviewerId } },
      }),
    ]);
    return {
      ...row,
      score: row.score.toString(),
      hasFeedback: groups.length > 0,
      feedbackSummary: groups.map((g) => ({
        decisionOptionId: g.decisionOptionId,
        count: g._count._all,
      })),
      myFeedback,
    };
  }
  private async assessment(id: string) {
    const row = await this.prisma.assessment.findUnique({
      where: { id },
      select: { modelVersion: { select: { calculatorVersionId: true } } },
    });
    if (!row) throw new NotFoundException('Assessment not found.');
    return row;
  }
  async putFeedback(id: string, reviewerId: string, decisionOptionId: string) {
    const row = await this.assessment(id);
    const decision = await this.prisma.decisionOption.findFirst({
      where: {
        id: decisionOptionId,
        calculatorVersionId: row.modelVersion.calculatorVersionId,
      },
      select: { id: true },
    });
    if (!decision)
      throw new BadRequestException(
        'Decision does not belong to assessment questionnaire.',
      );
    return this.prisma.feedback.upsert({
      where: { assessmentId_reviewerId: { assessmentId: id, reviewerId } },
      create: { assessmentId: id, reviewerId, decisionOptionId },
      update: { decisionOptionId },
    });
  }
  async stats(q: StatsQueryDto) {
    const { from, until } = dateRange(q);
    return this.cache.getOrSet(
      assessmentStatsKey(q),
      () => this.loadStats(q, from, until),
      ASSESSMENT_STATS_CACHE_TTL_MS,
    );
  }
  private async loadStats(q: StatsQueryDto, from?: Date, until?: Date) {
    const clauses = [Prisma.sql`TRUE`];
    if (q.calculatorId)
      clauses.push(Prisma.sql`cv.calculator_id = ${q.calculatorId}::uuid`);
    if (q.calculatorVersionId)
      clauses.push(
        Prisma.sql`mv.calculator_version_id = ${q.calculatorVersionId}::uuid`,
      );
    if (q.modelVersionId)
      clauses.push(Prisma.sql`a.model_version_id = ${q.modelVersionId}::uuid`);
    if (from) clauses.push(Prisma.sql`a.created_at >= ${from}`);
    if (until) clauses.push(Prisma.sql`a.created_at < ${until}`);
    const rows = await this.prisma.$queryRaw<
      { date: string; submitted: bigint; withFeedback: bigint }[]
    >(Prisma.sql`
      SELECT to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
        count(*) AS submitted, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM feedback f WHERE f.assessment_id = a.id)) AS "withFeedback"
      FROM assessments a JOIN model_versions mv ON mv.id = a.model_version_id
      JOIN calculator_versions cv ON cv.id = mv.calculator_version_id
      WHERE ${Prisma.join(clauses, ' AND ')} GROUP BY 1 ORDER BY 1`);
    const counts = new Map(
      rows.map((r) => [
        r.date,
        {
          date: r.date,
          submitted: Number(r.submitted),
          withFeedback: Number(r.withFeedback),
        },
      ]),
    );
    const start =
      from ?? (rows[0] ? new Date(rows[0].date + 'T00:00:00Z') : undefined);
    const end =
      until ??
      (rows.length
        ? new Date(
            new Date(rows[rows.length - 1].date + 'T00:00:00Z').getTime() +
              86400000,
          )
        : undefined);
    const days: { date: string; submitted: number; withFeedback: number }[] =
      [];
    if (start && end)
      for (let t = start.getTime(); t < end.getTime(); t += 86400000) {
        const date = new Date(t).toISOString().slice(0, 10);
        days.push(counts.get(date) ?? { date, submitted: 0, withFeedback: 0 });
      }
    return {
      totalSubmitted: rows.reduce((n, r) => n + Number(r.submitted), 0),
      totalWithFeedback: rows.reduce((n, r) => n + Number(r.withFeedback), 0),
      days,
    };
  }
}
