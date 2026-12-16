import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateResult } from '@/training/training-result';
import type { WorkerPayload } from '@/training/worker-payload';
import type { ScoringDto } from '@/calculators/management.dto';

type TestResult = {
  attempt: number;
  status: string;
  proposedFormula: ScoringDto;
  report: {
    baseModelVersionId: string;
    questionnaireVersionId: string;
    ordinalDecisionOptionIds: string[];
    sampleCounts: { TEST: { total: number } };
    selected: { TEST: { accuracy: number } };
    solver: { globalOptimalityClaimed: boolean };
    audit?: { reviewerId: string };
  };
};

const fixtureDir = resolve(__dirname, '../../../worker/tests/fixtures');
const payload = JSON.parse(
  readFileSync(resolve(fixtureDir, 'ordinal.json'), 'utf8'),
) as WorkerPayload;
const output = JSON.parse(
  readFileSync(resolve(fixtureDir, 'example-result.json'), 'utf8'),
) as Omit<TestResult, 'attempt' | 'status'>;

describe('Training result boundary', () => {
  it('rejects legacy weighted snapshots even when their weights happen to sum to 100', () => {
    const legacy = structuredClone(payload);
    delete legacy.scoringVersion;
    expect(() =>
      validateResult({ attempt: 1, status: 'SUCCEEDED', ...output }, legacy),
    ).toThrow('Invalid training result');
  });
  it('accepts the real step-1 serialized output', () => {
    expect(
      validateResult({ attempt: 1, status: 'SUCCEEDED', ...output }, payload)
        .status,
    ).toBe('SUCCEEDED');
  });
  it.each([
    (r: TestResult) => {
      r.attempt = 0;
    },
    (r: TestResult) => {
      r.report.baseModelVersionId = payload.questionnaireVersionId;
    },
    (r: TestResult) => {
      r.report.questionnaireVersionId = payload.baseModel.modelVersionId;
    },
    (r: TestResult) => {
      r.report.ordinalDecisionOptionIds.reverse();
    },
    (r: TestResult) => {
      r.proposedFormula.questionRules[0].weight = '100';
    },
    (r: TestResult) => {
      r.proposedFormula.decisionRules[0].minScore = '1';
    },
    (r: TestResult) => {
      r.report.sampleCounts.TEST.total += 1;
    },
    (r: TestResult) => {
      r.report.selected.TEST.accuracy = 0.123;
    },
    (r: TestResult) => {
      r.report.audit = { reviewerId: 'not allowed' };
    },
    (r: TestResult) => {
      r.report.solver.globalOptimalityClaimed = true;
    },
  ])(
    'rejects mismatched metadata, formula, metrics and extra fields',
    (mutate) => {
      const result = structuredClone({
        attempt: 1,
        status: 'SUCCEEDED',
        ...output,
      });
      mutate(result);
      expect(() => validateResult(result, payload)).toThrow(
        'Invalid training result',
      );
    },
  );
  it('allows only enumerated failure codes and no exception text', () => {
    expect(
      validateResult(
        { attempt: 1, status: 'FAILED', errorCode: 'TRAINING_ERROR' },
        payload,
      ).status,
    ).toBe('FAILED');
    expect(() =>
      validateResult(
        { attempt: 1, status: 'FAILED', errorCode: 'secret exception' },
        payload,
      ),
    ).toThrow();
    expect(() =>
      validateResult(
        {
          attempt: 1,
          status: 'FAILED',
          errorCode: 'TRAINING_ERROR',
          stack: 'secret',
        },
        payload,
      ),
    ).toThrow();
  });
});
