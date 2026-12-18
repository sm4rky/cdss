export const RATE_LIMIT_WINDOW_MS = 60_000;
export type RateLimitPolicy = {
  name: string;
  limit: number;
  identity: 'ip' | 'user';
  failClosed?: boolean;
};
const publicPolicy = (name: string, limit: number): RateLimitPolicy => ({
  name,
  limit,
  identity: 'ip',
});
export const RATE_LIMIT_POLICIES: Record<string, RateLimitPolicy> = {
  'CalculatorsController.getPublicCalculators': publicPolicy(
    'public-calculators',
    120,
  ),
  'AssessmentExecutionController.form': publicPolicy('assessment-form', 60),
  'AssessmentExecutionController.preview': publicPolicy(
    'assessment-preview',
    30,
  ),
  'AssessmentExecutionController.submit': publicPolicy('assessment-submit', 10),
  'AssessmentsController.stats': {
    name: 'assessment-stats',
    limit: 60,
    identity: 'user',
  },
  'TrainingController.preview': {
    name: 'training-samples',
    limit: 60,
    identity: 'user',
  },
  'TrainingController.create': {
    name: 'training-create',
    limit: 5,
    identity: 'user',
    failClosed: true,
  },
};
export const RATE_LIMIT_EXCLUDED_CONTROLLERS = new Set([
  'TrainingEventsController',
  'InternalTrainingController',
]);
export function rateLimitPolicy(endpoint: string): RateLimitPolicy {
  return (
    RATE_LIMIT_POLICIES[endpoint] ?? {
      name: endpoint,
      limit: 120,
      identity: 'user',
    }
  );
}
