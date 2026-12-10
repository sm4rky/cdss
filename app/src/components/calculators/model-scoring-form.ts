import { thresholdErrors } from '@/components/calculators/decision-thresholds';
import {
  optionWeightSchema,
  questionWeightSchema,
  type Model,
  type Questionnaire,
  type ScoringMethod,
  type ScoringRequest,
} from '@/schemas/calculator-management.schema';
import {
  createWeightGroup,
  displayedPercentages,
  percentageTotal,
  relativePayload,
  type WeightGroup,
} from '@/components/calculators/relative-weights';

export type ScoringValues = {
  questions: WeightGroup;
  methods: Record<string, ScoringMethod>;
  options: Record<string, WeightGroup>;
  decisions: { id: string; minScore: string }[];
};
export const usesOptions = (method: ScoringMethod) =>
  method === 'SINGLE_OPTION' || method === 'SUM_SELECTED';
export function initialScoringValues(
  questionnaire: Questionnaire,
  model: Model,
): ScoringValues {
  const questions = [...questionnaire.questions].sort(
    (a, b) => a.position - b.position,
  );
  const rules = new Map(
    model.questionRules.map((rule) => [rule.questionId, rule]),
  );
  return {
    questions: createWeightGroup(
      questions.map((question) => ({
        id: question.id,
        weight: rules.get(question.id)?.weight ?? '',
      })),
      true,
    ),
    methods: Object.fromEntries(
      questions.map((question) => [
        question.id,
        rules.get(question.id)?.scoringMethod ??
          (question.type === 'SINGLE_SELECT'
            ? 'SINGLE_OPTION'
            : question.type === 'MULTI_SELECT'
              ? 'SUM_SELECTED'
              : 'YES_NO'),
      ]),
    ),
    options: Object.fromEntries(
      questions.map((question) => [
        question.id,
        createWeightGroup(
          [...question.options]
            .sort((a, b) => a.position - b.position)
            .map((option) => ({
              id: option.id,
              weight:
                rules
                  .get(question.id)
                  ?.optionRules.find(
                    (item) => item.questionOptionId === option.id,
                  )?.weight ?? '',
            })),
          false,
        ),
      ]),
    ),
    decisions: [...questionnaire.decisionOptions]
      .sort((a, b) => a.position - b.position)
      .map((decision, index) => ({
        id: decision.id,
        minScore:
          index === 0
            ? '0'
            : (model.decisionRules.find(
                (rule) => rule.decisionOptionId === decision.id,
              )?.minScore ?? ''),
      })),
  };
}
export function scoringSubmission(
  values: ScoringValues,
  questionnaire: Questionnaire,
  confirm: boolean,
) {
  const errors: Record<string, string> = {};
  const body: ScoringRequest = { questionRules: [], decisionRules: [] };
  const percentages = displayedPercentages(values.questions);
  function validateGroup(
    group: WeightGroup,
    prefix: string,
    requireTotal: boolean,
  ) {
    const displays = displayedPercentages(group);
    group.entries.forEach((entry, index) => {
      const raw = group.relativeMode
        ? entry.relative.trim()
        : entry.percentage.trim();
      if (!raw) {
        if (confirm) errors[`${prefix}.${entry.id}`] = 'Enter a weight.';
        return;
      }
      const schema = group.relativeMode
        ? optionWeightSchema
        : questionWeightSchema;
      if (!schema.safeParse(raw).success)
        errors[`${prefix}.${entry.id}`] = group.relativeMode
          ? 'Use up to 12 integer digits and 6 decimal places.'
          : 'Use 0–100 with up to 2 decimal places.';
      if (confirm && !displays[index])
        errors[`${prefix}.${entry.id}`] = 'Enter a valid weight.';
    });
    if (confirm && requireTotal && percentageTotal(group) !== '100')
      errors[prefix] = 'Weights must total exactly 100%.';
  }
  validateGroup(values.questions, 'questions', true);
  values.questions.entries.forEach((entry, index) => {
    const question = questionnaire.questions.find(
      (item) => item.id === entry.id,
    )!;
    const method = values.methods[entry.id];
    const weight = percentages[index].trim();
    if (confirm && question.type === 'NUMBER')
      errors[`method.${entry.id}`] = 'Number scoring is not supported yet.';
    if (!weight) {
      if (
        usesOptions(method) &&
        relativePayload(values.options[entry.id]).some((value) => value)
      )
        errors[`questions.${entry.id}`] =
          'Enter a question weight before setting option weights.';
      return;
    }
    const allowed =
      question.type === 'YES_NO'
        ? ['YES_NO']
        : question.type === 'SINGLE_SELECT'
          ? ['SINGLE_OPTION']
          : question.type === 'MULTI_SELECT'
            ? ['SUM_SELECTED', 'ANY_SELECTED']
            : [];
    if (confirm && question.type !== 'NUMBER' && !allowed.includes(method))
      errors[`method.${entry.id}`] = 'Choose a compatible scoring method.';
    const options = values.options[entry.id];
    if (usesOptions(method))
      validateGroup(
        options,
        `options.${entry.id}`,
        options.relativeMode || options.percentEdited,
      );
    const payload = relativePayload(options);
    const optionRules = usesOptions(method)
      ? options.entries.flatMap((option, i) =>
          payload[i]
            ? [{ questionOptionId: option.id, weight: payload[i] }]
            : [],
        )
      : [];
    // API option weights are relative values, not percentages.
    if (usesOptions(method)) {
      payload.forEach((value, i) => {
        if (value && !optionWeightSchema.safeParse(value).success)
          errors[`options.${entry.id}.${options.entries[i].id}`] =
            'Use a nonnegative weight with up to 6 decimal places.';
      });
      if (
        confirm &&
        !payload.some(
          (value) =>
            optionWeightSchema.safeParse(value).success && /[1-9]/.test(value),
        )
      )
        errors[`options.${entry.id}`] =
          'At least one option weight must be greater than 0.';
    }
    body.questionRules.push({
      questionId: entry.id,
      weight,
      scoringMethod: method,
      optionRules,
    });
  });
  Object.assign(errors, thresholdErrors(values.decisions, confirm));
  values.decisions.forEach((decision) => {
    const value = decision.minScore.trim();
    if (value)
      body.decisionRules.push({
        decisionOptionId: decision.id,
        minScore: value,
      });
  });
  return { body, errors };
}
