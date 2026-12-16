import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';

describe('Option percentage migration (PostgreSQL)', () => {
  it('normalizes old ratios with stable rounding and preserves zero drafts', async () => {
    if (!process.env.TRAINING_TEST_DATABASE_URL)
      throw new Error(
        'TRAINING_TEST_DATABASE_URL must point to a disposable database.',
      );
    const client = new Client({
      connectionString: process.env.TRAINING_TEST_DATABASE_URL,
    });
    await client.connect();
    try {
      // Temporary tables shadow application tables; the migration cannot modify real models.
      await client.query(`
        CREATE TEMP TABLE question_options (id text PRIMARY KEY, position int NOT NULL);
        CREATE TEMP TABLE model_question_option_scoring_rules (
          model_question_scoring_rule_id text NOT NULL,
          question_option_id text NOT NULL,
          weight numeric(18,6) NOT NULL,
          CONSTRAINT model_question_option_scoring_rules_weight_nonnegative CHECK (weight >= 0 AND weight <> 'NaN'::numeric)
        );
        INSERT INTO question_options VALUES ('a',1),('b',2),('c',3);
        INSERT INTO model_question_option_scoring_rules VALUES
          ('ratio','a',1),('ratio','b',3),
          ('thirds','a',1),('thirds','b',1),('thirds','c',1),
          ('zero','a',0),('zero','b',0),
          ('tiny','a',0.000001),('tiny','b',999999999999.999999);
      `);
      await client.query(
        readFileSync(
          resolve(
            __dirname,
            '../prisma/migrations/20261216000000_option_weight_percentages/migration.sql',
          ),
          'utf8',
        ),
      );
      const { rows } = await client.query<{
        model_question_scoring_rule_id: string;
        weight: string;
      }>(
        'SELECT model_question_scoring_rule_id, weight FROM model_question_option_scoring_rules ORDER BY model_question_scoring_rule_id, question_option_id',
      );
      const weights = (group: string) =>
        rows
          .filter((r) => r.model_question_scoring_rule_id === group)
          .map((r) => r.weight);
      expect(weights('ratio')).toEqual(['25.00', '75.00']);
      expect(weights('thirds')).toEqual(['33.34', '33.33', '33.33']);
      expect(weights('zero')).toEqual(['0.00', '0.00']);
      expect(weights('tiny')).toEqual(['0.00', '100.00']);
      await expect(
        client.query(
          "UPDATE model_question_option_scoring_rules SET weight = 101 WHERE model_question_scoring_rule_id = 'ratio'",
        ),
      ).rejects.toMatchObject({ code: '23514' });
    } finally {
      await client.end();
    }
  });
});
