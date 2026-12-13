import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '@/generated/prisma/client';
import { assignSplits, majorityLabel } from '@/training/dataset';
import {
  validatedRequest,
  type CreateTrainingRunDto,
} from '@/training/training.dto';
import { basePayload, type WorkerPayload } from '@/training/worker-payload';
import type { ExecutionModel } from '@/assessments/scoring';

const fixture = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../../worker/tests/fixtures/ordinal.json'),
    'utf8',
  ),
) as WorkerPayload;

function request(): CreateTrainingRunDto {
  return {
    calculatorVersionId: fixture.questionnaireVersionId,
    baseModelVersionId: fixture.baseModel.modelVersionId,
    config: {
      consensusThreshold: 0.75,
      seed: 42,
      splitPercentages: { TRAIN: 60, VALIDATION: 20, TEST: 20 },
      ordinal: fixture.ordinal,
    },
  };
}

describe('Frozen training dataset preparation', () => {
  it('rejects ties, empty votes and insufficient agreement; threshold is inclusive', () => {
    const votes = (...ids: string[]) =>
      ids.map((decisionOptionId) => ({ decisionOptionId }));
    expect(majorityLabel([], 0.5)).toBeNull();
    expect(majorityLabel(votes('a', 'b'), 0.5)).toBeNull();
    expect(majorityLabel(votes('a', 'a', 'b'), 0.75)).toBeNull();
    expect(majorityLabel(votes('a', 'a', 'a', 'b'), 0.75)).toEqual({
      decisionOptionId: 'a',
      votes: 3,
      totalVotes: 4,
    });
    expect(majorityLabel(votes('a', 'a', 'a'), 1)?.decisionOptionId).toBe('a');
  });

  it('assigns exact nonempty splits reproducibly regardless of input ordering', () => {
    const config = request().config;
    const ids = fixture.samples.map((s) => s.assessmentId);
    const a = assignSplits(ids, config);
    const b = assignSplits([...ids].reverse(), config);
    expect([...a]).toEqual([...b]);
    expect(new Set(a.values()).size).toBe(3);
    expect([...a.values()].filter((s) => s === 'TRAIN')).toHaveLength(11);
    expect([...a.values()].filter((s) => s === 'VALIDATION')).toHaveLength(4);
    expect([...a.values()].filter((s) => s === 'TEST')).toHaveLength(3);
    expect([...assignSplits(ids, { ...config, seed: 43 })]).not.toEqual([...a]);
    expect(() => assignSplits([], config)).toThrow('nonempty');
    expect(() => assignSplits(ids.slice(0, 2), config)).toThrow('nonempty');
  });

  it('strictly validates service input, ordinal confirmation, ratios and seed', () => {
    expect(validatedRequest(request()).config.seed).toBe(42);
    const mutations: ((r: CreateTrainingRunDto) => void)[] = [
      (r) => {
        r.config.ordinal.businessOrderConfirmed = false;
      },
      (r) => {
        r.config.ordinal.decisionOptionIds = [];
      },
      (r) => {
        r.config.consensusThreshold = 0.49;
      },
      (r) => {
        r.config.seed = -1;
      },
      (r) => {
        r.config.splitPercentages.TEST = 30;
      },
      (r) => {
        r.config.splitPercentages.TEST = 0;
      },
      (r) => {
        r.baseModelVersionId = 'bad';
      },
      (r) => {
        Object.assign(r.config, { unknown: 1 });
      },
      (r) => {
        Object.assign(r.config, { ordinal: null });
      },
    ];
    for (const mutate of mutations) {
      const r = structuredClone(request());
      mutate(r);
      expect(() => validatedRequest(r)).toThrow();
    }
  });

  it('maps execution relations to the real Python contract and preserves ANY_SELECTED', () => {
    const m = fixture.baseModel;
    const model = {
      id: m.modelVersionId,
      calculatorVersion: {
        id: m.calculatorVersionId,
        questions: m.questions,
        decisionOptions: m.decisionOptions,
      },
      questionScoringRules: m.formula.questionRules.map((r) => ({
        ...r,
        weight: new Prisma.Decimal(r.weight),
        optionScoringRules: r.optionRules.map((o) => ({
          ...o,
          weight: new Prisma.Decimal(o.weight),
        })),
      })),
      decisionScoringRules: m.formula.decisionRules.map((r) => ({
        ...r,
        minScore: new Prisma.Decimal(r.minScore),
      })),
    } as unknown as ExecutionModel;
    const mapped = basePayload(model, fixture.ordinal);
    expect(mapped.baseModel.formula.questionRules[3]).toMatchObject({
      scoringMethod: 'ANY_SELECTED',
      weight: '40.00',
      optionRules: [],
    });
    expect(mapped.baseModel.questions).toEqual(m.questions);
    expect(mapped.ordinal).toEqual(fixture.ordinal);
    expect(() =>
      basePayload(model, {
        ...fixture.ordinal,
        decisionOptionIds: [...fixture.ordinal.decisionOptionIds].reverse(),
      }),
    ).toThrow('ordinal');
    model.calculatorVersion.questions[0].type = 'NUMBER';
    expect(() => basePayload(model, fixture.ordinal)).toThrow('invalid');
  });
});
