import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Prisma } from '@/generated/prisma/client';
import { ScoringDto } from '@/calculators/management.dto';
import { scoreAssessment, type ExecutionModel } from '@/assessments/scoring';

function model(method = 'SINGLE_OPTION', weights = ['25', '75']) {
  return {
    calculatorVersion: {
      questions: [
        { id: 'q1', type: 'YES_NO', options: [] },
        {
          id: 'q2',
          type: method === 'SINGLE_OPTION' ? 'SINGLE_SELECT' : 'MULTI_SELECT',
          options: [{ id: 'a' }, { id: 'b' }],
        },
      ],
      decisionOptions: [
        { id: 'low', label: 'Low', position: 1 },
        { id: 'high', label: 'High', position: 2 },
      ],
    },
    questionScoringRules: [
      {
        questionId: 'q1',
        weight: new Prisma.Decimal(60),
        scoringMethod: 'YES_NO',
        optionScoringRules: [],
      },
      {
        questionId: 'q2',
        weight: new Prisma.Decimal(40),
        scoringMethod: method,
        optionScoringRules: weights.map((weight, i) => ({
          questionOptionId: i ? 'b' : 'a',
          weight: new Prisma.Decimal(weight),
        })),
      },
    ],
    decisionScoringRules: [
      { decisionOptionId: 'low', minScore: new Prisma.Decimal(0) },
      { decisionOptionId: 'high', minScore: new Prisma.Decimal(30) },
    ],
  } as unknown as ExecutionModel;
}

describe('Canonical option percentages', () => {
  it('uses a fixed 100 denominator for single selection, including the largest option', () => {
    expect(
      scoreAssessment(model(), new Map([['q2', 'a']])).score.toString(),
    ).toBe('10');
    expect(
      scoreAssessment(model(), new Map([['q2', 'b']])).score.toString(),
    ).toBe('30');
    expect(scoreAssessment(model(), new Map()).score.toString()).toBe('0');
  });

  it('sums selected percentages for multiple selection', () => {
    const m = model('SUM_SELECTED');
    expect(scoreAssessment(m, new Map([['q2', ['a']]])).score.toString()).toBe(
      '10',
    );
    expect(
      scoreAssessment(m, new Map([['q2', ['a', 'b']]])).score.toString(),
    ).toBe('40');
  });

  it.each([
    ['1', '3'],
    ['0', '0'],
    ['101', '-1'],
    ['25.001', '74.999'],
  ])('rejects invalid percentages %s, %s', (a, b) => {
    expect(() =>
      scoreAssessment(model('SINGLE_OPTION', [a, b]), new Map()),
    ).toThrow();
  });

  it.each(['0.001', '1.123456', '-1'])(
    'rejects invalid option payload weight %s',
    (weight) => {
      const body = plainToInstance(ScoringDto, {
        questionRules: [
          {
            questionId: '00000000-0000-4000-8000-000000000001',
            weight: '100',
            scoringMethod: 'SINGLE_OPTION',
            optionRules: [
              {
                questionOptionId: '00000000-0000-4000-8000-000000000002',
                weight,
              },
            ],
          },
        ],
        decisionRules: [],
      });
      expect(validateSync(body).length).toBeGreaterThan(0);
    },
  );
});
