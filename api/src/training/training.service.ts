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
import { assignSplits, majorityLabel } from '@/training/dataset';
import { ConfigService } from '@nestjs/config';
import { trainingConfig } from '@/training/training.config';
import { TrainingDispatcher } from '@/training/training-dispatcher';
import { validateResult } from '@/training/training-result';
import type { WorkerPayload } from '@/training/worker-payload';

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
  ) {
    this.settings = trainingConfig(config);
  }

  // No HTTP creation route yet. Future clinician controller passes its verified actor ID.
  async createRun(input: CreateTrainingRunDto, requestedById: string) {
    const request = validatedRequest(input);
    if (!isUUID(requestedById))
      throw new BadRequestException('Invalid requesting clinician ID.');
    const run = await this.prisma.$transaction(
      async (tx) => {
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
        if (
          model.status !== 'READY' ||
          model.calculatorVersion.status !== 'READY'
        )
          throw new ConflictException(
            'Base model and questionnaire must be READY.',
          );
        const payload = basePayload(model, request.config.ordinal);
        const decisionIds = payload.ordinal.decisionOptionIds;
        const validFeedback = {
          reviewer: { role: 'CLINICIAN' as const },
          decisionOptionId: { in: decisionIds },
        };
        // Persisted assessments are submissions; previews never create rows. Prisma batches
        // the nested feedback relation, so query count does not grow per assessment.
        const assessments = await tx.assessment.findMany({
          where: {
            modelVersion: { calculatorVersionId: request.calculatorVersionId },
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
        const eligible = assessments.flatMap((a) => {
          const label = majorityLabel(
            a.feedback,
            request.config.consensusThreshold,
          );
          if (!label) return [];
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
        const splits = assignSplits(
          eligible.map((a) => a.id),
          request.config,
        );
        payload.samples = eligible.map((a) => ({
          assessmentId: a.id,
          answers: a.answers.map(({ questionId, value }) => ({
            questionId,
            value,
          })),
          labelDecisionOptionId: a.label.decisionOptionId,
          split: splits.get(a.id)!,
        }));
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
    this.dispatcher.kick(); // Only after commit; polling recovers a crash before this call.
    return run;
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
        AND lease_expires_at > NOW()`;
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
    const updated = await this.prisma.trainingRun.updateMany({
      where: {
        id,
        status: 'RUNNING',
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
