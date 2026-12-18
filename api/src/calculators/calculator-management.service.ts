import { CacheService } from '@/cache/cache.service';
import {
  questionnaireVersionDetailsKey,
  modelVersionDetailsKey,
  QUESTIONNAIRE_VERSION_DETAILS_CACHE_TTL_MS,
  MODEL_VERSION_DETAILS_CACHE_TTL_MS,
} from '@/cache/cache.keys';
import { formulaCheck } from '@/training/training-result';
import type { WorkerPayload } from '@/training/worker-payload';
import {
  CalculatorListQueryDto,
  PublicationFilter,
  type CalculatorListResponseDto,
} from '@/calculators/calculator-list.dto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { QuestionnaireDto, ScoringDto } from '@/calculators/management.dto';
import type {
  CalculatorResponseDto,
  CalculatorDetailResponseDto,
  QuestionnaireDetailResponseDto,
  ModelDetailResponseDto,
  AssessmentSummaryDto,
  ModelResponseDto,
  QuestionnaireResponseDto,
} from '@/calculators/management-response.dto';

const questionnaireInclude = {
  questions: {
    orderBy: { position: 'asc' },
    include: { options: { orderBy: { position: 'asc' } } },
  },
  decisionOptions: { orderBy: { position: 'asc' } },
  modelVersions: { orderBy: { version: 'asc' } },
} satisfies Prisma.CalculatorVersionInclude;
const modelInclude = {
  questionScoringRules: {
    include: {
      optionScoringRules: { include: { questionOption: true } },
      question: true,
    },
    orderBy: { question: { position: 'asc' } },
  },
  decisionScoringRules: {
    include: { decisionOption: true },
    orderBy: { decisionOption: { position: 'asc' } },
  },
} satisfies Prisma.ModelVersionInclude;
type Tx = Prisma.TransactionClient;
type Questionnaire = Prisma.CalculatorVersionGetPayload<{
  include: typeof questionnaireInclude;
}>;
type Model = Prisma.ModelVersionGetPayload<{ include: typeof modelInclude }>;
function invalid(field: string, message: string): never {
  throw new BadRequestException({ message: `${field}: ${message}`, field });
}
function unique(values: string[], field: string) {
  if (new Set(values).size !== values.length) invalid(field, 'duplicate IDs');
}
function positions(rows: { position: number }[], field: string) {
  if (rows.some((row, index) => row.position !== index + 1))
    invalid(field, 'positions must be continuous starting at 1');
}
function draft(status: string) {
  if (status !== 'DRAFT')
    throw new ConflictException(
      'READY content is immutable. Create a new draft.',
    );
}

@Injectable()
export class CalculatorManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  // Serializable transactions protect all status reads and dependent writes. Retry only
  // serialization/deadlock and allocation uniqueness conflicts, with a bounded budget.
  private async write<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.prisma.$transaction(work, {
          isolationLevel: 'Serializable',
          timeout: 15000,
        });
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== 'P2034' && code !== 'P2002') throw error;
        if (attempt === 4)
          throw new ConflictException('Concurrent update; retry the request.');
        await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
      }
    }
    throw new ConflictException('Concurrent update.');
  }

  private async calculator(tx: Tx, id: string) {
    const row = await tx.calculator.findUnique({
      where: { id },
      include: {
        publicModelVersion: { include: { calculatorVersion: true } },
        versions: { orderBy: { version: 'asc' } },
      },
    });
    if (!row) throw new NotFoundException('calculatorId not found.');
    const { publicModelVersion: model, ...rest } = row;
    return {
      ...rest,
      publication: model
        ? {
            modelVersionId: model.id,
            modelVersion: model.version,
            calculatorVersionId: model.calculatorVersionId,
            version: model.calculatorVersion.version,
          }
        : null,
    };
  }
  private async questionnaire(tx: Tx, calculatorId: string, id: string) {
    const row = await tx.calculatorVersion.findFirst({
      where: { id, calculatorId },
      include: questionnaireInclude,
    });
    if (!row)
      throw new NotFoundException(
        'calculatorVersionId not found in this calculator.',
      );
    return row;
  }
  private async model(
    tx: Tx,
    calculatorId: string,
    calculatorVersionId: string,
    id: string,
  ) {
    const row = await tx.modelVersion.findFirst({
      where: { id, calculatorVersionId, calculatorVersion: { calculatorId } },
      include: modelInclude,
    });
    if (!row)
      throw new NotFoundException(
        'modelVersionId not found in this calculator version.',
      );
    return row;
  }
  private modelResponse(row: Model): ModelResponseDto {
    const { questionScoringRules, decisionScoringRules, ...rest } = row;
    return {
      ...rest,
      questionRules: questionScoringRules.map((r) => ({
        questionId: r.questionId,
        weight: r.weight.toString(),
        scoringMethod: r.scoringMethod,
        optionRules: [...r.optionScoringRules]
          .sort((a, b) => a.questionOption.position - b.questionOption.position)
          .map((o) => ({
            questionOptionId: o.questionOptionId,
            weight: o.weight.toString(),
          })),
      })),
      decisionRules: decisionScoringRules.map((r) => ({
        decisionOptionId: r.decisionOptionId,
        minScore: r.minScore.toString(),
      })),
    };
  }
  async list(p: CalculatorListQueryDto): Promise<CalculatorListResponseDto> {
    return this.prisma.$transaction(
      async (tx) => {
        // Counts follow search, but not the active publication tab or page.
        // Escape LIKE metacharacters so a typed % or _ is a literal name search.
        const base: Prisma.CalculatorWhereInput = p.search
          ? {
              name: {
                contains: p.search.replace(/[\\%_]/g, '\\$&'),
                mode: 'insensitive',
              },
            }
          : {};
        const all = await tx.calculator.count({ where: base });
        const published = await tx.calculator.count({
          where: { ...base, publicModelVersionId: { not: null } },
        });
        const counts = { all, published, unpublished: all - published };
        const where: Prisma.CalculatorWhereInput = {
          ...base,
          ...(p.publication === PublicationFilter.PUBLISHED
            ? { publicModelVersionId: { not: null } }
            : p.publication === PublicationFilter.UNPUBLISHED
              ? { publicModelVersionId: null }
              : {}),
        };
        const total =
          p.publication === PublicationFilter.PUBLISHED
            ? counts.published
            : p.publication === PublicationFilter.UNPUBLISHED
              ? counts.unpublished
              : counts.all;
        const rows = await tx.calculator.findMany({
          where,
          skip: (p.page - 1) * p.pageSize,
          take: p.pageSize,
          orderBy: [{ [p.sortBy]: p.sortOrder }, { id: 'asc' }],
          include: {
            publicModelVersion: { include: { calculatorVersion: true } },
          },
        });
        const items = rows.map(({ publicModelVersion: m, ...r }) => ({
          ...r,
          publication: m
            ? {
                modelVersionId: m.id,
                modelVersion: m.version,
                calculatorVersionId: m.calculatorVersionId,
                version: m.calculatorVersion.version,
              }
            : null,
        }));
        return {
          items,
          total,
          counts,
          page: p.page,
          pageSize: p.pageSize,
          totalPages: Math.ceil(total / p.pageSize),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  private async assessmentSummary(
    tx: Tx,
    where: Prisma.AssessmentWhereInput,
  ): Promise<AssessmentSummaryDto> {
    const totalSubmitted = await tx.assessment.count({ where });
    const totalWithFeedback = await tx.assessment.count({
      where: { ...where, feedback: { some: {} } },
    });
    return { totalSubmitted, totalWithFeedback };
  }
  async get(id: string): Promise<CalculatorDetailResponseDto> {
    return this.prisma.$transaction(
      async (tx) => {
        const row = await this.calculator(tx, id);
        return {
          ...row,
          assessmentSummary: await this.assessmentSummary(tx, {
            modelVersion: { calculatorVersion: { calculatorId: id } },
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async create(name: string, actor: string): Promise<CalculatorResponseDto> {
    return this.write(async (tx) => {
      const row = await tx.calculator.create({
        data: { name, createdBy: actor, updatedBy: actor },
      });
      return this.calculator(tx, row.id);
    });
  }
  async rename(
    id: string,
    name: string,
    actor: string,
  ): Promise<CalculatorResponseDto> {
    return this.write(async (tx) => {
      await this.calculator(tx, id);
      await tx.calculator.update({
        where: { id },
        data: { name, updatedBy: actor },
      });
      return this.calculator(tx, id);
    });
  }
  async getVersion(
    c: string,
    v: string,
  ): Promise<QuestionnaireDetailResponseDto> {
    return this.prisma.$transaction(
      async (tx) => {
        const metadata = await tx.calculatorVersion.findFirst({
          where: { id: v, calculatorId: c },
          include: { modelVersions: questionnaireInclude.modelVersions },
        });
        if (!metadata)
          throw new NotFoundException(
            'calculatorVersionId not found in this calculator.',
          );
        const load = async () => {
          const row = await tx.calculatorVersion.findFirstOrThrow({
            where: { id: v, calculatorId: c },
            select: {
              questions: questionnaireInclude.questions,
              decisionOptions: questionnaireInclude.decisionOptions,
            },
          });
          return row;
        };
        const content =
          metadata.status === 'READY'
            ? await this.cache.getOrSet(
                questionnaireVersionDetailsKey(c, v),
                load,
                QUESTIONNAIRE_VERSION_DETAILS_CACHE_TTL_MS,
              )
            : await load();
        const { modelVersions, ...row } = metadata;
        return {
          ...row,
          ...content,
          modelVersions,
          assessmentSummary: await this.assessmentSummary(tx, {
            modelVersion: { calculatorVersionId: v },
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async createVersion(
    c: string,
    sourceId: string | undefined,
    actor: string,
  ): Promise<QuestionnaireResponseDto> {
    return this.write(async (tx) => {
      await this.calculator(tx, c);
      const source = sourceId
        ? await this.questionnaire(tx, c, sourceId)
        : undefined;
      if (source && source.status !== 'READY')
        throw new ConflictException('sourceVersionId must be READY.');
      const max = await tx.calculatorVersion.aggregate({
        where: { calculatorId: c },
        _max: { version: true },
      });
      const row = await tx.calculatorVersion.create({
        data: {
          calculatorId: c,
          version: (max._max.version ?? 0) + 1,
          createdBy: actor,
          updatedBy: actor,
          questions: source
            ? {
                create: source.questions.map((q) => ({
                  prompt: q.prompt,
                  type: q.type,
                  position: q.position,
                  options: {
                    create: q.options.map((o) => ({
                      label: o.label,
                      position: o.position,
                    })),
                  },
                })),
              }
            : undefined,
          decisionOptions: source
            ? {
                create: source.decisionOptions.map((o) => ({
                  label: o.label,
                  position: o.position,
                })),
              }
            : undefined,
        },
      });
      return this.questionnaire(tx, c, row.id);
    });
  }
  async saveQuestionnaire(
    c: string,
    v: string,
    body: QuestionnaireDto,
    actor: string,
  ): Promise<QuestionnaireResponseDto> {
    return this.write(async (tx) => {
      const current = await this.questionnaire(tx, c, v);
      draft(current.status);
      unique(
        body.questions.flatMap((q) => (q.id ? [q.id] : [])),
        'questions',
      );
      unique(
        body.questions.flatMap((q) =>
          q.options.flatMap((o) => (o.id ? [o.id] : [])),
        ),
        'questions.options',
      );
      unique(
        body.decisionOptions.flatMap((o) => (o.id ? [o.id] : [])),
        'decisionOptions',
      );
      for (const [i, q] of body.questions.entries()) {
        const old = current.questions.find((x) => x.id === q.id);
        if (q.id && !old)
          invalid(`questions[${i}].id`, 'not in this questionnaire');
        for (const [j, o] of q.options.entries())
          if (o.id && !old?.options.some((x) => x.id === o.id))
            invalid(`questions[${i}].options[${j}].id`, 'not in this question');
      }
      for (const [i, d] of body.decisionOptions.entries())
        if (d.id && !current.decisionOptions.some((x) => x.id === d.id))
          invalid(`decisionOptions[${i}].id`, 'not in this questionnaire');
      // A DRAFT questionnaire cannot have models. Delete omitted children before parents.
      const keptQ = body.questions.flatMap((q) => (q.id ? [q.id] : []));
      const keptO = body.questions.flatMap((q) =>
        q.options.flatMap((o) => (o.id ? [o.id] : [])),
      );
      await tx.questionOption.deleteMany({
        where: { question: { calculatorVersionId: v }, id: { notIn: keptO } },
      });
      await tx.question.deleteMany({
        where: { calculatorVersionId: v, id: { notIn: keptQ } },
      });
      await tx.decisionOption.deleteMany({
        where: {
          calculatorVersionId: v,
          id: {
            notIn: body.decisionOptions.flatMap((o) => (o.id ? [o.id] : [])),
          },
        },
      });
      for (const q of body.questions) {
        const data = { prompt: q.prompt, type: q.type, position: q.position };
        const question = q.id
          ? await tx.question.update({ where: { id: q.id }, data })
          : await tx.question.create({
              data: { ...data, calculatorVersionId: v },
            });
        for (const o of q.options) {
          const data = { label: o.label, position: o.position };
          if (o.id)
            await tx.questionOption.update({ where: { id: o.id }, data });
          else
            await tx.questionOption.create({
              data: { ...data, questionId: question.id },
            });
        }
      }
      for (const d of body.decisionOptions) {
        const data = { label: d.label, position: d.position };
        if (d.id) await tx.decisionOption.update({ where: { id: d.id }, data });
        else
          await tx.decisionOption.create({
            data: { ...data, calculatorVersionId: v },
          });
      }
      await tx.calculatorVersion.update({
        where: { id: v },
        data: { updatedBy: actor },
      });
      return this.questionnaire(tx, c, v);
    });
  }
  private validateQuestionnaire(q: Questionnaire) {
    if (!q.questions.length)
      invalid('questions', 'at least one question is required');
    if (!q.decisionOptions.length)
      invalid('decisionOptions', 'at least one decision is required');
    positions(q.questions, 'questions');
    positions(q.decisionOptions, 'decisionOptions');
    for (const [i, row] of q.questions.entries()) {
      positions(row.options, `questions[${i}].options`);
      if (
        ['SINGLE_SELECT', 'MULTI_SELECT'].includes(row.type) &&
        row.options.length < 2
      )
        invalid(`questions[${i}].options`, 'at least two options are required');
      if (['YES_NO', 'NUMBER'].includes(row.type) && row.options.length)
        invalid(
          `questions[${i}].options`,
          'this question type cannot have options',
        );
    }
  }
  async confirmVersion(
    c: string,
    v: string,
    actor: string,
  ): Promise<QuestionnaireResponseDto> {
    return this.write(async (tx) => {
      const row = await this.questionnaire(tx, c, v);
      if (row.status === 'READY') return row;
      this.validateQuestionnaire(row);
      await tx.calculatorVersion.update({
        where: { id: v },
        data: { status: 'READY', updatedBy: actor },
      });
      return this.questionnaire(tx, c, v);
    });
  }
  async getModel(
    c: string,
    v: string,
    m: string,
  ): Promise<ModelDetailResponseDto> {
    return this.prisma.$transaction(
      async (tx) => {
        const metadata = await tx.modelVersion.findFirst({
          where: {
            id: m,
            calculatorVersionId: v,
            calculatorVersion: { calculatorId: c },
          },
        });
        if (!metadata)
          throw new NotFoundException(
            'modelVersionId not found in this calculator version.',
          );
        const load = async () => {
          const response = this.modelResponse(await this.model(tx, c, v, m));
          return {
            questionRules: response.questionRules,
            decisionRules: response.decisionRules,
          };
        };
        const content =
          metadata.status === 'READY'
            ? await this.cache.getOrSet(
                modelVersionDetailsKey(c, v, m),
                load,
                MODEL_VERSION_DETAILS_CACHE_TTL_MS,
              )
            : await load();
        return {
          ...metadata,
          ...content,
          assessmentSummary: await this.assessmentSummary(tx, {
            modelVersionId: m,
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async createModel(
    c: string,
    v: string,
    sourceId: string | undefined,
    actor: string,
  ): Promise<ModelResponseDto> {
    return this.write(async (tx) => {
      const questionnaire = await this.questionnaire(tx, c, v);
      if (questionnaire.status !== 'READY')
        throw new ConflictException('calculatorVersionId must be READY.');
      const source = sourceId
        ? await this.model(tx, c, v, sourceId)
        : undefined;
      if (source && source.status !== 'READY')
        throw new ConflictException('sourceModelVersionId must be READY.');
      const max = await tx.modelVersion.aggregate({
        where: { calculatorVersionId: v },
        _max: { version: true },
      });
      const row = await tx.modelVersion.create({
        data: {
          calculatorVersionId: v,
          version: (max._max.version ?? 0) + 1,
          source: 'MANUAL',
          parentModelId: source?.id,
          createdBy: actor,
          updatedBy: actor,
          questionScoringRules: source
            ? {
                create: source.questionScoringRules.map((r) => ({
                  questionId: r.questionId,
                  weight: r.weight,
                  scoringMethod: r.scoringMethod,
                  optionScoringRules: {
                    create: r.optionScoringRules.map((o) => ({
                      questionOptionId: o.questionOptionId,
                      weight: o.weight,
                    })),
                  },
                })),
              }
            : undefined,
          decisionScoringRules: source
            ? {
                create: source.decisionScoringRules.map((r) => ({
                  decisionOptionId: r.decisionOptionId,
                  minScore: r.minScore,
                })),
              }
            : undefined,
        },
      });
      return this.modelResponse(await this.model(tx, c, v, row.id));
    });
  }
  async saveScoring(
    c: string,
    v: string,
    m: string,
    body: ScoringDto,
    actor: string,
  ): Promise<ModelResponseDto> {
    return this.write((tx) =>
      this.saveScoringInTransaction(tx, c, v, m, body, actor),
    );
  }
  private async saveScoringInTransaction(
    tx: Tx,
    c: string,
    v: string,
    m: string,
    body: ScoringDto,
    actor: string,
  ) {
    const model = await this.model(tx, c, v, m);
    draft(model.status);
    const questionnaire = await this.questionnaire(tx, c, v);
    unique(
      body.questionRules.map((r) => r.questionId),
      'questionRules',
    );
    unique(
      body.decisionRules.map((r) => r.decisionOptionId),
      'decisionRules',
    );
    for (const [i, r] of body.questionRules.entries()) {
      const q = questionnaire.questions.find((q) => q.id === r.questionId);
      if (!q)
        invalid(`questionRules[${i}].questionId`, 'not in this questionnaire');
      if (new Prisma.Decimal(r.weight).gt(100))
        invalid(`questionRules[${i}].weight`, 'must be between 0 and 100');
      unique(
        r.optionRules.map((o) => o.questionOptionId),
        `questionRules[${i}].optionRules`,
      );
      for (const [j, o] of r.optionRules.entries()) {
        if (new Prisma.Decimal(o.weight).gt(100))
          invalid(
            `questionRules[${i}].optionRules[${j}].weight`,
            'must be between 0 and 100',
          );
        if (!q.options.some((x) => x.id === o.questionOptionId))
          invalid(
            `questionRules[${i}].optionRules[${j}].questionOptionId`,
            'not in this question',
          );
      }
    }
    for (const [i, r] of body.decisionRules.entries()) {
      if (
        !questionnaire.decisionOptions.some((d) => d.id === r.decisionOptionId)
      )
        invalid(
          `decisionRules[${i}].decisionOptionId`,
          'not in this questionnaire',
        );
      if (new Prisma.Decimal(r.minScore).gt(100))
        invalid(`decisionRules[${i}].minScore`, 'must be between 0 and 100');
    }
    await tx.modelQuestionOptionScoringRule.deleteMany({
      where: { modelQuestionScoringRule: { modelVersionId: m } },
    });
    await tx.modelQuestionScoringRule.deleteMany({
      where: { modelVersionId: m },
    });
    await tx.modelDecisionScoringRule.deleteMany({
      where: { modelVersionId: m },
    });
    for (const r of body.questionRules)
      await tx.modelQuestionScoringRule.create({
        data: {
          modelVersionId: m,
          questionId: r.questionId,
          weight: new Prisma.Decimal(r.weight),
          scoringMethod: r.scoringMethod,
          optionScoringRules: {
            create: r.optionRules.map((o) => ({
              questionOptionId: o.questionOptionId,
              weight: new Prisma.Decimal(o.weight),
            })),
          },
        },
      });
    await tx.modelDecisionScoringRule.createMany({
      data: body.decisionRules.map((r) => ({
        modelVersionId: m,
        decisionOptionId: r.decisionOptionId,
        minScore: new Prisma.Decimal(r.minScore),
      })),
    });
    await tx.modelVersion.update({
      where: { id: m },
      data: { updatedBy: actor },
    });
    return this.modelResponse(await this.model(tx, c, v, m));
  }
  async acceptTrainingRun(id: string, actor: string) {
    return this.write(async (tx) => {
      const run = await tx.trainingRun.findUnique({
        where: { id },
        include: { baseModelVersion: true, resultModel: true },
      });
      if (!run) throw new NotFoundException('Training run not found.');
      const v = run.baseModelVersion.calculatorVersionId;
      const q = await tx.calculatorVersion.findUniqueOrThrow({
        where: { id: v },
      });
      if (run.resultModel)
        return this.modelResponse(
          await this.model(tx, q.calculatorId, v, run.resultModel.id),
        );
      if (run.status !== 'SUCCEEDED' || !run.proposedFormula)
        throw new ConflictException(
          'A successful run with a proposed formula is required.',
        );
      const formula = formulaCheck(
        run.datasetSnapshot as unknown as WorkerPayload,
        run.proposedFormula,
      );
      const max = await tx.modelVersion.aggregate({
        where: { calculatorVersionId: v },
        _max: { version: true },
      });
      const model = await tx.modelVersion.create({
        data: {
          calculatorVersionId: v,
          version: (max._max.version ?? 0) + 1,
          status: 'DRAFT',
          source: 'TRAINING',
          parentModelId: run.baseModelVersionId,
          trainingRunId: id,
          createdBy: actor,
          updatedBy: actor,
        },
      });
      await this.saveScoringInTransaction(
        tx,
        q.calculatorId,
        v,
        model.id,
        formula,
        actor,
      );
      const saved = await this.model(tx, q.calculatorId, v, model.id);
      this.validateModel(
        await this.questionnaire(tx, q.calculatorId, v),
        saved,
      );
      return this.modelResponse(saved);
    });
  }
  private validateModel(q: Questionnaire, m: Model) {
    if (m.questionScoringRules.length !== q.questions.length)
      invalid('questionRules', 'one rule is required for every question');
    if (m.decisionScoringRules.length !== q.decisionOptions.length)
      invalid('decisionRules', 'one rule is required for every decision');
    const total = m.questionScoringRules.reduce(
      (sum, r) => sum.plus(r.weight),
      new Prisma.Decimal(0),
    );
    if (!total.eq(100))
      invalid('questionRules.weight', 'weights must sum to exactly 100');
    for (const [i, question] of q.questions.entries()) {
      const r = m.questionScoringRules.find(
        (r) => r.questionId === question.id,
      );
      if (!r) invalid(`questions[${i}]`, 'missing scoring rule');
      if (question.type === 'NUMBER')
        invalid(
          `questions[${i}]`,
          'NUMBER scoring is not supported by the current schema',
        );
      const allowed: Record<string, string[]> = {
        YES_NO: ['YES_NO'],
        SINGLE_SELECT: ['SINGLE_OPTION'],
        MULTI_SELECT: ['SUM_SELECTED', 'ANY_SELECTED'],
      };
      if (!allowed[question.type]?.includes(r.scoringMethod))
        invalid(
          `questions[${i}].scoringMethod`,
          'incompatible with question type',
        );
      const weighted = ['SINGLE_OPTION', 'SUM_SELECTED'].includes(
        r.scoringMethod,
      );
      if (weighted) {
        if (
          r.optionScoringRules.length !== question.options.length ||
          question.options.some(
            (o) =>
              !r.optionScoringRules.some((x) => x.questionOptionId === o.id),
          )
        )
          invalid(
            `questions[${i}].optionRules`,
            'one weight is required for every option',
          );
        const total = r.optionScoringRules.reduce(
          (sum, o) => sum.plus(o.weight),
          new Prisma.Decimal(0),
        );
        if (!total.eq(100))
          invalid(
            `questions[${i}].optionRules`,
            'weights must sum to exactly 100',
          );
      } else if (r.optionScoringRules.length)
        invalid(
          `questions[${i}].optionRules`,
          'this scoring method does not use option weights',
        );
    }
    let previous = new Prisma.Decimal(-1);
    for (const [i, d] of q.decisionOptions.entries()) {
      const rule = m.decisionScoringRules.find(
        (r) => r.decisionOptionId === d.id,
      );
      if (!rule) invalid(`decisionOptions[${i}]`, 'missing decision rule');
      if (i === 0 && !rule.minScore.eq(0))
        invalid(`decisionOptions[${i}].minScore`, 'first threshold must be 0');
      if (rule.minScore.lt(previous))
        invalid(
          `decisionOptions[${i}].minScore`,
          'thresholds must not decrease by decision position',
        );
      previous = rule.minScore;
    }
  }
  async confirmModel(
    c: string,
    v: string,
    m: string,
    actor: string,
  ): Promise<ModelResponseDto> {
    return this.write(async (tx) => {
      const model = await this.model(tx, c, v, m);
      if (model.status === 'READY') return this.modelResponse(model);
      const q = await this.questionnaire(tx, c, v);
      if (q.status !== 'READY')
        throw new ConflictException('Questionnaire must be READY.');
      this.validateModel(q, model);
      await tx.modelVersion.update({
        where: { id: m },
        data: { status: 'READY', updatedBy: actor },
      });
      return this.modelResponse(await this.model(tx, c, v, m));
    });
  }
  async publish(
    c: string,
    m: string | null,
    actor: string,
  ): Promise<CalculatorResponseDto> {
    return this.write(async (tx) => {
      await this.calculator(tx, c);
      if (m !== null) {
        const model = await tx.modelVersion.findFirst({
          where: { id: m, calculatorVersion: { calculatorId: c } },
          include: { calculatorVersion: true },
        });
        if (!model)
          throw new NotFoundException(
            'modelVersionId not found in this calculator.',
          );
        if (
          model.status !== 'READY' ||
          model.calculatorVersion.status !== 'READY'
        )
          throw new ConflictException(
            'Both model and questionnaire must be READY.',
          );
      }
      await tx.calculator.update({
        where: { id: c },
        data: { publicModelVersionId: m, updatedBy: actor },
      });
      return this.calculator(tx, c);
    });
  }
}
