import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { Prisma, TrainingSplit } from '@/generated/prisma/client';
import type { TrainingConfigDto } from '@/training/training.dto';

export const splitOrder = [
  TrainingSplit.TRAIN,
  TrainingSplit.VALIDATION,
  TrainingSplit.TEST,
];

export function classifyLabel(
  feedback: { decisionOptionId: string }[],
  consensusThreshold: number,
) {
  const counts = new Map<string, number>();
  for (const f of feedback)
    counts.set(f.decisionOptionId, (counts.get(f.decisionOptionId) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return { reason: 'belowConsensusThreshold' } as const;
  if (ranked[1] && ranked[0][1] === ranked[1][1])
    return { reason: 'tiedVotes' } as const;
  const [decisionOptionId, votes] = ranked[0];
  // Decimal comparison makes the configured agreement boundary inclusive.
  if (
    new Prisma.Decimal(votes).lt(
      new Prisma.Decimal(consensusThreshold).mul(feedback.length),
    )
  )
    return { reason: 'belowConsensusThreshold' } as const;
  return {
    label: { decisionOptionId, votes, totalVotes: feedback.length },
  } as const;
}

export function majorityLabel(
  feedback: { decisionOptionId: string }[],
  consensusThreshold: number,
) {
  return classifyLabel(feedback, consensusThreshold).label ?? null;
}

export function planSplits(ids: string[], config: TrainingConfigDto) {
  const quotas = splitOrder.map((s) => ids.length * config.splitPercentages[s]);
  const counts = quotas.map((q) => Math.floor(q / 100));
  const priority = splitOrder
    .map((_, i) => i)
    .sort((a, b) => (quotas[b] % 100) - (quotas[a] % 100) || a - b);
  for (const i of priority.slice(
    0,
    ids.length - counts.reduce((a, b) => a + b, 0),
  ))
    counts[i]++;
  const key = (id: string) =>
    createHash('sha256').update(`${config.seed}:${id}`).digest('hex');
  const shuffled = ids
    .map((id) => ({ id, key: key(id) }))
    .sort((a, b) => a.key.localeCompare(b.key) || a.id.localeCompare(b.id));
  const assigned = new Map<string, TrainingSplit>();
  let offset = 0;
  for (const [i, split] of splitOrder.entries()) {
    for (const row of shuffled.slice(offset, offset + counts[i]))
      assigned.set(row.id, split);
    offset += counts[i];
  }
  const splitCounts = {
    TRAIN: counts[0],
    VALIDATION: counts[1],
    TEST: counts[2],
  };
  const emptySplits = splitOrder.filter((split) => splitCounts[split] === 0);
  return { assigned, splitCounts, emptySplits };
}

export function assignSplits(ids: string[], config: TrainingConfigDto) {
  const plan = planSplits(ids, config);
  assertTrainableSplits(plan.emptySplits);
  return plan.assigned;
}

export function assertTrainableSplits(emptySplits: TrainingSplit[]) {
  if (emptySplits.length)
    throw new BadRequestException(
      'Dataset is too small: TRAIN, VALIDATION and TEST must be nonempty.',
    );
}
