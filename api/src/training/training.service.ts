import { CacheService } from '@/cache/cache.service';
import {
  trainingRunResultKey,
  TRAINING_RUN_RESULT_CACHE_TTL_MS,
} from '@/cache/cache.keys';
import { dateRange } from '@/assessments/assessments.service';
import { TrainingListQueryDto } from '@/training/training-list.dto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { isUUID, validateSync } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';
import { Prisma, TrainingStatus } from '@/generated/prisma/client';
import { executionInclude, validateAnswers } from '@/assessments/scoring';
import { ExecuteAssessmentDto } from '@/assessments/assessment.dto';
import {
  CreateTrainingRunDto,
  validatedRequest,
} from '@/training/training.dto';
import { basePayload } from '@/training/worker-payload';
import {
  assertTrainableSplits,
  classifyLabel,
  planSplits,
} from '@/training/dataset';
import { ConfigService } from '@nestjs/config';
import { trainingConfig } from '@/training/training.config';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { validateResult } from '@/training/training-result';
import type { WorkerPayload } from '@/training/worker-payload';
import {
  TrainingEventsService,
  trainingNotification,
} from '@/training/training-events.service';
import { NotificationsService } from '@/push/notifications.service';

// JSON serialization deliberately strips class instances and undefined fields.
function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

@Injectable()
export class TrainingService {
  private readonly settings;
  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
    private readonly dispatcher: TrainingDispatcher,
    private readonly events: TrainingEventsService,
    private readonly notifications: NotificationsService,
    private readonly cache?: CacheService,
  ) {
    this.settings = trainingConfig(config);
  }

  // All clinician routes use the shared CLINICIAN access policy.
  async createRun(input: CreateTrainingRunDto, requestedById: string) {
    const run = await this.prisma.$transaction(
      async (tx) => {
        const { request, model, payload, eligible, splits, emptySplits } =
          await this.prepareDataset(tx, input, requestedById);
        assertTrainableSplits(emptySplits);
        const frozenAt = new Date();
        const run = await tx.trainingRun.create({
          data: {
            baseModelVersionId: model.id,
            requestedById,
            status: TrainingStatus.QUEUED,
            config: json(request.config),
            datasetSnapshot: json(payload),
            datasetFrozenAt: frozenAt,
          },
          select: { id: true, status: true, datasetFrozenAt: true },
        });
        await tx.trainingSample.createMany({
          data: eligible.map((a) => ({
            trainingRunId: run.id,
            assessmentId: a.id,
            labelDecisionOptionId: a.label.decisionOptionId,
            split: splits.get(a.id)!,
            labelProvenance: json({
              method: 'CLINICIAN_MAJORITY',
              sourceModelVersionId: a.modelVersionId,
              assessmentCreatedAt: a.createdAt,
              ...a.label,
              consensusThreshold: request.config.consensusThreshold,
              feedback: a.feedback,
            }),
          })),
        });
        return run;
      },
      { isolationLevel: 'RepeatableRead', timeout: 15000 },
    );
    this.events.statusChanged(run.id, run.status);
    this.dispatcher.kick(); // Only after commit; polling recovers a crash before this call.
    return run;
  }

  async preview(input: CreateTrainingRunDto, requestedById: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const prepared = await this.prepareDataset(tx, input, requestedById);
        return prepared.preview;
      },
      { isolationLevel: 'RepeatableRead', timeout: 15000 },
    );
  }

  // Both reads and freezing use one consistent source view and exactly the same preparation.
  private async prepareDataset(
    tx: Prisma.TransactionClient,
    input: CreateTrainingRunDto,
    requestedById: string,
  ) {
    const request = validatedRequest(input);
    if (!isUUID(requestedById))
      throw new BadRequestException('Invalid requesting clinician ID.');
    const actor = await tx.user.findUnique({
      where: { id: requestedById },
      select: { role: true },
    });
    if (actor?.role !== 'CLINICIAN')
      throw new ForbiddenException('A CLINICIAN account is required.');
    const model = await tx.modelVersion.findFirst({
      where: {
        id: request.baseModelVersionId,
        calculatorVersionId: request.calculatorVersionId,
      },
      include: executionInclude,
    });
    if (!model)
      throw new NotFoundException(
        'Base model not found in calculator version.',
      );
    if (model.status !== 'READY' || model.calculatorVersion.status !== 'READY')
      throw new ConflictException(
        'Base model and questionnaire must be READY.',
      );
    const payload = basePayload(model, request.config.ordinal);
    const { from, until } = dateRange(request.config);
    const sourceIds = request.config.sourceModelVersionIds;
    if (sourceIds) {
      const sources = await tx.modelVersion.findMany({
        where: {
          id: { in: sourceIds },
          calculatorVersionId: request.calculatorVersionId,
          status: 'READY',
        },
        select: { id: true },
      });
      if (sources.length !== sourceIds.length)
        throw new BadRequestException(
          'Source models must be READY and belong to the selected questionnaire version.',
        );
    }
    const decisionIds = payload.ordinal.decisionOptionIds;
    const validFeedback = {
      reviewer: { role: 'CLINICIAN' as const },
      decisionOptionId: { in: decisionIds },
    };
    // Persisted assessments are submissions; previews never create rows. Prisma batches
    // the nested feedback relation, so query count does not grow per assessment.
    const assessments = await tx.assessment.findMany({
      where: {
        modelVersionId: sourceIds ? { in: sourceIds } : undefined,
        modelVersion: { calculatorVersionId: request.calculatorVersionId },
        createdAt: { gte: from, lt: until },
        feedback: { some: validFeedback },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        answers: true,
        modelVersionId: true,
        createdAt: true,
        feedback: {
          where: validFeedback,
          orderBy: { id: 'asc' },
          select: {
            id: true,
            reviewerId: true,
            decisionOptionId: true,
            updatedAt: true,
          },
        },
      },
    });
    const excludedCounts = { tiedVotes: 0, belowConsensusThreshold: 0 };
    const eligible = assessments.flatMap((a) => {
      const classification = classifyLabel(
        a.feedback,
        request.config.consensusThreshold,
      );
      if (classification.reason) {
        excludedCounts[classification.reason]++;
        return [];
      }
      const label = classification.label;
      const dto = plainToInstance(ExecuteAssessmentDto, {
        modelVersionId: model.id,
        answers: a.answers,
      });
      if (validateSync(dto).length)
        throw new BadRequestException(
          `Invalid stored answers for assessment ${a.id}.`,
        );
      validateAnswers(model, dto.answers);
      return [{ ...a, label, answers: dto.answers }];
    });
    const splitPlan = planSplits(
      eligible.map((a) => a.id),
      request.config,
    );
    const splits = splitPlan.assigned;
    payload.samples = eligible.map((a) => ({
      assessmentId: a.id,
      sourceModelVersionId: a.modelVersionId,
      assessmentCreatedAt: a.createdAt.toISOString(),
      answers: a.answers.map(({ questionId, value }) => ({
        questionId,
        value,
      })),
      labelDecisionOptionId: a.label.decisionOptionId,
      split: splits.get(a.id)!,
    }));
    payload.datasetSelection = {
      sourceModelVersionIds: sourceIds ?? [
        ...new Set(eligible.map((a) => a.modelVersionId)),
      ],
      from: from?.toISOString(),
      until: until?.toISOString(),
    };

    const preview = {
      consideredAssessmentCount: assessments.length,
      eligibleSampleCount: eligible.length,
      excludedCounts,
      labelCounts: payload.baseModel.decisionOptions.map((decision) => ({
        decisionOptionId: decision.id,
        count: eligible.filter(
          (sample) => sample.label.decisionOptionId === decision.id,
        ).length,
      })),
      splitCounts: splitPlan.splitCounts,
      canTrain: splitPlan.emptySplits.length === 0,
      reasons: splitPlan.emptySplits.length
        ? [{ code: 'EMPTY_SPLITS' as const, splits: splitPlan.emptySplits }]
        : [],
    };
    return {
      request,
      model,
      payload,
      eligible,
      splits,
      emptySplits: splitPlan.emptySplits,
      preview,
    };
  }

  async list(q: TrainingListQueryDto) {
    const { from, until } = dateRange(q);
    const where: Prisma.TrainingRunWhereInput = {
      baseModelVersionId: q.baseModelVersionId,
      status: q.status,
      baseModelVersion: {
        calculatorVersionId: q.calculatorVersionId,
        calculatorVersion: { calculatorId: q.calculatorId },
      },
      createdAt: { gte: from, lt: until },
    };
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.trainingRun.count({ where });
        const items = await tx.trainingRun.findMany({
          where,
          orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          select: {
            id: true,
            baseModelVersionId: true,
            requestedById: true,
            status: true,
            stage: true,
            createdAt: true,
            updatedAt: true,
            startedAt: true,
            finishedAt: true,
            cancelRequestedAt: true,
            errorCode: true,
            resultModel: { select: { id: true, version: true, status: true } },
            baseModelVersion: {
              select: {
                id: true,
                version: true,
                calculatorVersionId: true,
                calculatorVersion: {
                  select: { id: true, version: true, calculatorId: true },
                },
              },
            },
          },
        });
        return {
          items,
          total,
          page: q.page,
          pageSize: q.pageSize,
          totalPages: Math.ceil(total / q.pageSize),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async detail(id: string) {
    const run = await this.prisma.trainingRun.findUnique({
      where: { id },
      select: {
        id: true,
        baseModelVersionId: true,
        requestedById: true,
        status: true,
        stage: true,
        config: true,
        createdAt: true,
        updatedAt: true,
        datasetFrozenAt: true,
        startedAt: true,
        finishedAt: true,
        cancelRequestedAt: true,
        errorCode: true,

        resultModel: {
          select: {
            id: true,
            calculatorVersionId: true,
            version: true,
            status: true,
          },
        },
        baseModelVersion: {
          select: {
            id: true,
            version: true,
            status: true,
            calculatorVersionId: true,
            calculatorVersion: {
              select: {
                id: true,
                version: true,
                status: true,
                calculatorId: true,
                calculator: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
    if (!run) throw new NotFoundException('Training run not found.');
    const load = () =>
      this.prisma.trainingRun.findUniqueOrThrow({
        where: { id },
        select: { proposedFormula: true, report: true },
      });
    const result =
      run.status === 'SUCCEEDED' && this.cache
        ? await this.cache.getOrSet(
            trainingRunResultKey(id),
            load,
            TRAINING_RUN_RESULT_CACHE_TTL_MS,
          )
        : await load();
    const { resultModel, baseModelVersion, ...metadata } = run;
    return { ...metadata, ...result, resultModel, baseModelVersion };
  }
  async cancel(id: string) {
    const now = new Date();
    // PostgreSQL rechecks the status predicate after a concurrent writer commits.
    // Cancelling immediately fences claims, callbacks and recovery; it does not stop Python.
    const updated = await this.prisma.trainingRun.updateMany({
      where: { id, status: { in: ['QUEUED', 'RUNNING'] } },
      data: {
        status: 'CANCELLED',
        cancelRequestedAt: now,
        finishedAt: now,
        leaseExpiresAt: null,
      },
    });
    if (updated.count) this.events.statusChanged(id, TrainingStatus.CANCELLED);
    return this.detail(id);
  }

  async claim(id: string) {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        attempt: number;
        leaseExpiresAt: Date;
      }[]
    >`UPDATE training_runs SET status = 'RUNNING', started_at = NOW(),
      updated_at = NOW(), attempt_count = attempt_count + 1,
      lease_expires_at = NOW() + ${this.settings.leaseSeconds} * INTERVAL '1 second'
      WHERE id = ${id}::uuid AND status = 'QUEUED'
        AND cancel_requested_at IS NULL
        AND dataset_snapshot IS NOT NULL AND dataset_snapshot <> 'null'::jsonb
        AND dataset_frozen_at IS NOT NULL AND attempt_count < ${this.settings.maxAttempts}
      RETURNING id, attempt_count AS attempt, lease_expires_at AS "leaseExpiresAt"`;
    if (!rows.length) {
      if (
        !(await this.prisma.trainingRun.findUnique({
          where: { id },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Training run not found.');
      throw new ConflictException({
        code: 'TRAINING_NOT_CLAIMABLE',
        message: 'Training run cannot be claimed.',
      });
    }
    this.events.statusChanged(id, TrainingStatus.RUNNING);
    return {
      ...rows[0],
      status: TrainingStatus.RUNNING,
      leaseSeconds: this.settings.leaseSeconds,
    };
  }

  async renewLease(id: string, attempt: number) {
    const updated = await this.prisma.$executeRaw`UPDATE training_runs
      SET lease_expires_at = NOW() + ${this.settings.leaseSeconds} * INTERVAL '1 second', updated_at = NOW()
      WHERE id = ${id}::uuid AND status = 'RUNNING' AND attempt_count = ${attempt}
        AND cancel_requested_at IS NULL AND lease_expires_at > NOW()`;
    if (!updated)
      throw new ConflictException({
        code: 'TRAINING_ATTEMPT_STALE',
        message: 'Training attempt is no longer active.',
      });
    return { id, attempt };
  }

  async result(id: string, input: unknown) {
    const run = await this.prisma.trainingRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException('Training run not found.');
    const body = validateResult(
      input,
      run.datasetSnapshot as unknown as WorkerPayload,
    );
    // A committed attempt can retry its HTTP callback, but can never overwrite it.
    if (
      run.attemptCount === body.attempt &&
      ['SUCCEEDED', 'FAILED'].includes(run.status)
    )
      return {
        id,
        status: run.status,
        attempt: run.attemptCount,
        alreadyCompleted: true,
      };
    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.trainingRun.updateMany({
        where: {
          id,
          status: 'RUNNING',
          cancelRequestedAt: null,
          attemptCount: body.attempt,
          leaseExpiresAt: { gt: new Date() },
        },
        data: {
          status: body.status,
          finishedAt: new Date(),
          leaseExpiresAt: null,
          ...(body.status === 'SUCCEEDED'
            ? {
                proposedFormula: json(body.proposedFormula),
                report: json(body.report),
                errorCode: null,
              }
            : { errorCode: body.errorCode }),
        },
      });
      if (updated.count)
        await this.notifications.create(
          trainingNotification({
            id,
            requestedById: run.requestedById,
            status: body.status,
          }),
          tx,
        );
      return updated;
    });
    if (!updated.count) {
      const current = await this.prisma.trainingRun.findUnique({
        where: { id },
      });
      if (
        current?.attemptCount === body.attempt &&
        ['SUCCEEDED', 'FAILED'].includes(current.status)
      )
        return {
          id,
          status: current.status,
          attempt: body.attempt,
          alreadyCompleted: true,
        };
      throw new ConflictException({
        code: 'TRAINING_ATTEMPT_STALE',
        message: 'Training attempt is no longer active.',
      });
    }
    this.events.statusChanged(id, body.status);
    return {
      id,
      status: body.status,
      attempt: body.attempt,
      alreadyCompleted: false,
    };
  }

  async dataset(id: string) {
    const run = await this.prisma.trainingRun.findUnique({
      where: { id },
      select: { status: true, datasetSnapshot: true, datasetFrozenAt: true },
    });
    if (!run) throw new NotFoundException('Training run not found.');
    if (
      run.status !== TrainingStatus.RUNNING ||
      !run.datasetSnapshot ||
      !run.datasetFrozenAt
    )
      throw new ConflictException(
        'Training dataset is available only for a claimed run.',
      );
    return run.datasetSnapshot;
  }
}
