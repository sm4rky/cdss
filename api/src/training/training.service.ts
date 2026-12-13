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

// JSON serialization deliberately strips class instances and undefined fields.
function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

@Injectable()
export class TrainingService {
  constructor(private readonly prisma: PrismaService) {}

  // No HTTP creation route yet. Future clinician controller passes its verified actor ID.
  async createRun(input: CreateTrainingRunDto, requestedById: string) {
    const request = validatedRequest(input);
    if (!isUUID(requestedById))
      throw new BadRequestException('Invalid requesting clinician ID.');
    return this.prisma.$transaction(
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
  }

  async claim(id: string) {
    // PostgreSQL rechecks the predicate after concurrent row-lock waits.
    const updated = await this.prisma.trainingRun.updateMany({
      where: {
        id,
        status: TrainingStatus.QUEUED,
        datasetSnapshot: { not: Prisma.DbNull },
        datasetFrozenAt: { not: null },
      },
      data: {
        status: TrainingStatus.RUNNING,
        startedAt: new Date(),
        attemptCount: { increment: 1 },
      },
    });
    if (!updated.count) {
      if (
        !(await this.prisma.trainingRun.findUnique({
          where: { id },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Training run not found.');
      throw new ConflictException('Training run cannot be claimed.');
    }
    return { id, status: TrainingStatus.RUNNING };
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
