-- Canonical option percentages, using largest-remainder rounding to 100.00.
-- Historical assessment scores and frozen training snapshots/reports are unchanged.
BEGIN;
LOCK TABLE "model_question_option_scoring_rules" IN ACCESS EXCLUSIVE MODE;
WITH shares AS (
  SELECT o.model_question_scoring_rule_id, o.question_option_id, q.position,
         o.weight / NULLIF(SUM(o.weight) OVER (PARTITION BY o.model_question_scoring_rule_id), 0) * 10000 AS units
  FROM model_question_option_scoring_rules o
  JOIN question_options q ON q.id = o.question_option_id
), ranked AS (
  SELECT *, FLOOR(units) AS whole,
         ROW_NUMBER() OVER (PARTITION BY model_question_scoring_rule_id ORDER BY units - FLOOR(units) DESC, position, question_option_id) AS rank,
         10000 - SUM(FLOOR(units)) OVER (PARTITION BY model_question_scoring_rule_id) AS remaining
  FROM shares WHERE units IS NOT NULL
)
UPDATE model_question_option_scoring_rules o
SET weight = (r.whole + CASE WHEN r.rank <= r.remaining THEN 1 ELSE 0 END) / 100
FROM ranked r
WHERE o.model_question_scoring_rule_id = r.model_question_scoring_rule_id
  AND o.question_option_id = r.question_option_id;
ALTER TABLE model_question_option_scoring_rules
  ALTER COLUMN weight TYPE DECIMAL(5,2),
  DROP CONSTRAINT model_question_option_scoring_rules_weight_nonnegative,
  ADD CONSTRAINT model_question_option_scoring_rules_weight_range CHECK (weight BETWEEN 0 AND 100 AND weight <> 'NaN'::numeric);
COMMIT;
