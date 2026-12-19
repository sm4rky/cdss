// Run from api/: node prisma/tests/constraints.cjs
// All fixture writes are rolled back, including when an assertion fails.
require('dotenv/config');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  let checks = 0;
  const query = (sql, params) => client.query(sql, params);
  async function insert(table, values) {
    const keys = Object.keys(values);
    const result = await query(
      `INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(',')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
      Object.values(values),
    );
    return result.rows[0];
  }
  function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    checks++;
  }
  async function rejects(sql, params, code, constraint) {
    await query('SAVEPOINT expected_failure');
    let error;
    try {
      await query(sql, params);
    } catch (caught) {
      error = caught;
    }
    await query('ROLLBACK TO SAVEPOINT expected_failure');
    await query('RELEASE SAVEPOINT expected_failure');
    assert.equal(error?.code, code, `Expected ${code}: ${sql}`);
    checks++;
    if (constraint) {
      assert.equal(error.constraint, constraint);
      checks++;
    }
  }
  try {
    await query('BEGIN');
    const now = new Date();
    const user = await insert('users', {
      id: randomUUID(),
      sub: `constraint-test-${randomUUID()}`,
    });
    assert.equal(user.role, 'PUBLIC');
    assert.equal(user.name, null);
    checks += 2;
    await rejects(
      'INSERT INTO users (id, sub) VALUES ($1, $2)',
      [randomUUID(), user.sub],
      '23505',
      'users_sub_key',
    );
    await rejects(
      'INSERT INTO users (id) VALUES ($1)',
      [randomUUID()],
      '23502',
    );
    const audit = { created_by: user.id, updated_by: user.id, updated_at: now };
    const calculator = await insert('calculators', {
      id: randomUUID(),
      name: 'Transaction-only test',
      ...audit,
    });
    const cv = await insert('calculator_versions', {
      id: randomUUID(),
      calculator_id: calculator.id,
      version: 1,
      ...audit,
    });
    const otherCv = await insert('calculator_versions', {
      id: randomUUID(),
      calculator_id: calculator.id,
      version: 2,
      ...audit,
    });
    const model = await insert('model_versions', {
      id: randomUUID(),
      calculator_version_id: cv.id,
      version: 1,
      source: 'MANUAL',
      ...audit,
    });
    assert.equal(model.status, 'DRAFT');
    checks++;
    const derived = await insert('model_versions', {
      id: randomUUID(),
      calculator_version_id: cv.id,
      version: 2,
      source: 'MANUAL',
      parent_model_id: model.id,
      ...audit,
    });
    const question = await insert('questions', {
      id: randomUUID(),
      calculator_version_id: cv.id,
      prompt: 'Test?',
      type: 'SINGLE_SELECT',
      position: 0,
    });
    const option = await insert('question_options', {
      id: randomUUID(),
      question_id: question.id,
      label: 'Option',
      position: 0,
    });
    const decision = await insert('decision_options', {
      id: randomUUID(),
      calculator_version_id: cv.id,
      label: 'Low',
      position: 0,
    });
    const rule = await insert('model_question_scoring_rules', {
      id: randomUUID(),
      model_version_id: model.id,
      question_id: question.id,
      weight: '16.67',
      scoring_method: 'SINGLE_OPTION',
    });
    assert.equal(rule.weight, '16.67'); // Incomplete DRAFT weight sum is allowed.
    checks++;
    await insert('model_question_option_scoring_rules', {
      model_question_scoring_rule_id: rule.id,
      question_option_id: option.id,
      weight: '2',
    });
    await insert('model_decision_scoring_rules', {
      model_version_id: model.id,
      decision_option_id: decision.id,
      min_score: '0',
    });
    const assessment = await insert('assessments', {
      id: randomUUID(),
      model_version_id: model.id,
      answers: { [question.id]: option.id },
      score: '16.6700',
      decision_option_id: decision.id,
    });
    assert.equal(assessment.user_id, null);
    assert.equal(assessment.score, '16.6700');
    checks += 2;
    const feedback = await insert('feedback', {
      id: randomUUID(),
      assessment_id: assessment.id,
      reviewer_id: user.id,
      decision_option_id: decision.id,
      updated_at: now,
    });
    const run = await insert('training_runs', {
      id: randomUUID(),
      base_model_version_id: model.id,
      requested_by_id: user.id,
      config: {},
      updated_at: now,
    });
    assert.equal(run.status, 'QUEUED');
    assert.equal(run.attempt_count, 0);
    for (const key of [
      'stage',
      'dataset_frozen_at',
      'proposed_formula',
      'report',
      'error_code',
      'started_at',
      'finished_at',
      'cancel_requested_at',
      'lease_expires_at',
    ]) {
      assert.equal(run[key], null);
    }
    checks += 11;
    await insert('training_samples', {
      training_run_id: run.id,
      assessment_id: assessment.id,
      label_decision_option_id: decision.id,
      split: 'TRAIN',
      label_provenance: {},
    });
    await query(
      'UPDATE model_versions SET training_run_id = $1 WHERE id = $2',
      [run.id, derived.id],
    );

    // Both question and option percentages have inclusive 0..100 boundaries.
    for (const [table, column, idColumn, id, values] of [
      ['model_question_scoring_rules', 'weight', 'id', rule.id, ['0', '100']],
      [
        'model_question_option_scoring_rules',
        'weight',
        'question_option_id',
        option.id,
        ['0', '100'],
      ],
      [
        'model_decision_scoring_rules',
        'min_score',
        'model_version_id',
        model.id,
        ['0', '100'],
      ],
      ['assessments', 'score', 'id', assessment.id, ['0', '100']],
    ]) {
      for (const value of values) {
        await query(
          `UPDATE "${table}" SET "${column}" = $1 WHERE "${idColumn}" = $2`,
          [value, id],
        );
        checks++;
      }
    }
    for (const [table, column, idColumn, id, values] of [
      ['calculator_versions', 'version', 'id', cv.id, [0, -1]],
      ['model_versions', 'version', 'id', model.id, [0, -1]],
      [
        'model_question_scoring_rules',
        'weight',
        'id',
        rule.id,
        ['-0.01', '100.01', 'NaN'],
      ],
      [
        'model_question_option_scoring_rules',
        'weight',
        'question_option_id',
        option.id,
        ['-0.01', '100.01', 'NaN'],
      ],
      [
        'model_decision_scoring_rules',
        'min_score',
        'model_version_id',
        model.id,
        ['-0.0001', '100.0001', 'NaN'],
      ],
      [
        'assessments',
        'score',
        'id',
        assessment.id,
        ['-0.0001', '100.0001', 'NaN'],
      ],
      ['training_runs', 'attempt_count', 'id', run.id, [-1]],
    ]) {
      for (const value of values) {
        await rejects(
          `UPDATE "${table}" SET "${column}" = $1 WHERE "${idColumn}" = $2`,
          [value, id],
          '23514',
        );
      }
    }
    await rejects(
      'UPDATE model_versions SET parent_model_id = id WHERE id = $1',
      [model.id],
      '23514',
      'model_versions_parent_not_self',
    );
    await rejects(
      'UPDATE model_versions SET calculator_version_id = $1 WHERE id = $2',
      [otherCv.id, derived.id],
      '23503',
    );
    await rejects(
      'UPDATE model_versions SET parent_model_id = $1 WHERE id = $2',
      [randomUUID(), derived.id],
      '23503',
    );
    await rejects(
      'UPDATE calculators SET public_model_version_id = $1 WHERE id = $2',
      [randomUUID(), calculator.id],
      '23503',
    );
    await rejects(
      'UPDATE calculators SET created_by = $1 WHERE id = $2',
      [randomUUID(), calculator.id],
      '23503',
    );
    await rejects(
      'UPDATE calculator_versions SET version = 1 WHERE id = $1',
      [otherCv.id],
      '23505',
    );
    await rejects(
      'UPDATE model_versions SET version = 1 WHERE id = $1',
      [derived.id],
      '23505',
    );
    await rejects(
      'UPDATE model_versions SET training_run_id = $1 WHERE id = $2',
      [run.id, model.id],
      '23505',
    );
    await rejects(
      'INSERT INTO feedback SELECT $1::uuid, assessment_id, reviewer_id, decision_option_id, created_at, updated_at FROM feedback WHERE id = $2',
      [randomUUID(), feedback.id],
      '23505',
    );
    await rejects(
      'INSERT INTO model_question_scoring_rules SELECT $1::uuid, model_version_id, question_id, weight, scoring_method FROM model_question_scoring_rules WHERE id = $2',
      [randomUUID(), rule.id],
      '23505',
    );
    await rejects(
      'INSERT INTO model_question_option_scoring_rules SELECT * FROM model_question_option_scoring_rules WHERE question_option_id = $1',
      [option.id],
      '23505',
    );
    await rejects(
      'INSERT INTO model_decision_scoring_rules SELECT * FROM model_decision_scoring_rules WHERE model_version_id = $1',
      [model.id],
      '23505',
    );
    await rejects(
      'INSERT INTO training_samples SELECT * FROM training_samples WHERE training_run_id = $1',
      [run.id],
      '23505',
    );
    for (const [table, id] of [
      ['users', user.id],
      ['calculators', calculator.id],
      ['calculator_versions', cv.id],
      ['model_versions', model.id],
      ['questions', question.id],
      ['question_options', option.id],
      ['decision_options', decision.id],
      ['assessments', assessment.id],
      ['training_runs', run.id],
    ]) {
      await rejects(`DELETE FROM "${table}" WHERE id = $1`, [id], '23503');
    }
    // Notification and push delivery constraints.
    const columns = (
      await query(
        "SELECT column_name, is_nullable, udt_name FROM information_schema.columns WHERE table_schema='public' AND table_name='push_deliveries' ORDER BY ordinal_position",
      )
    ).rows;
    equal(
      columns.map((c) => c.column_name),
      [
        'id',
        'notification_id',
        'push_subscription_id',
        'status',
        'attempt_count',
        'sent_at',
        'created_at',
        'next_attempt_at',
      ],
    );
    equal(
      columns.filter((c) => c.is_nullable === 'YES').map((c) => c.column_name),
      ['sent_at'],
    );
    equal(
      columns.slice(0, 3).map((c) => c.udt_name),
      ['uuid', 'uuid', 'uuid'],
    );
    equal(
      columns
        .filter((c) =>
          ['sent_at', 'created_at', 'next_attempt_at'].includes(c.column_name),
        )
        .map((c) => c.udt_name),
      ['timestamptz', 'timestamptz', 'timestamptz'],
    );
    equal(
      (
        await query(
          "SELECT enumlabel FROM pg_enum WHERE enumtypid='public.push_delivery_status'::regtype ORDER BY enumsortorder",
        )
      ).rows.map((r) => r.enumlabel),
      ['PENDING', 'SENT', 'FAILED'],
    );
    const foreignKeys = (
      await query(
        "SELECT a.attname AS column_name, c.confrelid::regclass::text AS target, c.confdeltype FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1] WHERE c.conrelid='public.push_deliveries'::regclass AND c.contype='f' ORDER BY a.attname",
      )
    ).rows;
    equal(foreignKeys, [
      {
        column_name: 'notification_id',
        target: 'notifications',
        confdeltype: 'c',
      },
      {
        column_name: 'push_subscription_id',
        target: 'push_subscriptions',
        confdeltype: 'c',
      },
    ]);
    const indexes = (
      await query(
        "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='push_deliveries'",
      )
    ).rows;
    equal(
      indexes.some(
        (i) =>
          i.indexname === 'push_deliveries_push_subscription_id_idx' &&
          i.indexdef.includes('(push_subscription_id)'),
      ),
      true,
    );
    equal(
      indexes.some(
        (i) =>
          i.indexdef.includes('UNIQUE') &&
          i.indexdef.includes('(notification_id, push_subscription_id)'),
      ),
      true,
    );

    equal(
      indexes.some(
        (i) =>
          i.indexname === 'push_deliveries_status_next_attempt_at_idx' &&
          i.indexdef.includes('(status, next_attempt_at)'),
      ),
      true,
    );

    const userId = randomUUID();
    await query('INSERT INTO users (id, sub) VALUES ($1, $2)', [
      userId,
      `notification-test-${randomUUID()}`,
    ]);
    const notificationIds = [randomUUID(), randomUUID()];
    for (const id of notificationIds) {
      const row = (
        await query(
          "INSERT INTO notifications (id, user_id, type, title, body) VALUES ($1, $2, 'TEST', 'Fixture', 'Rollback only') RETURNING *",
          [id, userId],
        )
      ).rows[0];
      equal(row.read_at, null);
      equal(row.data, null);
      equal(row.created_at instanceof Date, true);
    }
    const subscriptionIds = [randomUUID(), randomUUID()];
    const endpoints = subscriptionIds.map(
      (id) => `https://example.invalid/push/${id}`,
    );
    for (let i = 0; i < subscriptionIds.length; i++) {
      await query(
        "INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, 'fixture-key', 'fixture-auth')",
        [subscriptionIds[i], userId, endpoints[i]],
      );
    }
    await rejects(
      "INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, 'key', 'auth')",
      [randomUUID(), userId, endpoints[0]],
      '23505',
      'push_subscriptions_endpoint_key',
    );
    const deliveryIds = [randomUUID(), randomUUID(), randomUUID()];
    const pairs = [
      [notificationIds[0], subscriptionIds[0]],
      [notificationIds[0], subscriptionIds[1]],
      [notificationIds[1], subscriptionIds[0]],
    ];
    for (let i = 0; i < pairs.length; i++) {
      const row = (
        await query(
          'INSERT INTO push_deliveries (id, notification_id, push_subscription_id) VALUES ($1, $2, $3) RETURNING *',
          [deliveryIds[i], ...pairs[i]],
        )
      ).rows[0];
      equal(row.next_attempt_at instanceof Date, true);
      equal(row.status, 'PENDING');
      equal(row.attempt_count, 0);
      equal(row.sent_at, null);
      equal(row.created_at instanceof Date, true);
    }
    await rejects(
      'INSERT INTO push_deliveries (id, notification_id, push_subscription_id) VALUES ($1, $2, $3)',
      [randomUUID(), ...pairs[0]],
      '23505',
      'push_deliveries_notification_id_push_subscription_id_key',
    );
    await rejects(
      'UPDATE push_deliveries SET notification_id=$1 WHERE id=$2',
      [randomUUID(), deliveryIds[0]],
      '23503',
      'push_deliveries_notification_id_fkey',
    );
    await rejects(
      'UPDATE push_deliveries SET push_subscription_id=$1 WHERE id=$2',
      [randomUUID(), deliveryIds[0]],
      '23503',
      'push_deliveries_push_subscription_id_fkey',
    );
    await rejects(
      'UPDATE push_deliveries SET attempt_count=-1 WHERE id=$1',
      [deliveryIds[0]],
      '23514',
      'push_deliveries_attempt_count_nonnegative',
    );
    for (const column of [
      'notification_id',
      'push_subscription_id',
      'status',
      'attempt_count',
      'created_at',
      'next_attempt_at',
    ]) {
      await rejects(
        `UPDATE push_deliveries SET ${column}=NULL WHERE id=$1`,
        [deliveryIds[0]],
        '23502',
      );
    }
    await rejects(
      "UPDATE push_deliveries SET status='DELIVERED' WHERE id=$1",
      [deliveryIds[0]],
      '22P02',
    );
    await query(
      "UPDATE push_deliveries SET status='SENT', attempt_count=1, sent_at=CURRENT_TIMESTAMP WHERE id=$1",
      [deliveryIds[0]],
    );
    const sent = (
      await query(
        'SELECT status, attempt_count, sent_at FROM push_deliveries WHERE id=$1',
        [deliveryIds[0]],
      )
    ).rows[0];
    equal(sent.status, 'SENT');
    equal(sent.attempt_count, 1);
    equal(sent.sent_at instanceof Date, true);
    await query(
      "UPDATE push_deliveries SET status='FAILED', attempt_count=3 WHERE id=$1",
      [deliveryIds[1]],
    );
    equal(
      (
        await query('SELECT status FROM push_deliveries WHERE id=$1', [
          deliveryIds[1],
        ])
      ).rows[0].status,
      'FAILED',
    );

    // Delete only fixture parents: each FK must cascade its own delivery rows.
    await query('DELETE FROM notifications WHERE id=$1', [notificationIds[0]]);
    equal(
      (
        await query('SELECT id FROM push_deliveries WHERE id=ANY($1::uuid[])', [
          deliveryIds,
        ])
      ).rows.map((r) => r.id),
      [deliveryIds[2]],
    );
    equal(
      (
        await query(
          'SELECT id FROM push_subscriptions WHERE id=ANY($1::uuid[])',
          [subscriptionIds],
        )
      ).rowCount,
      2,
    );
    await query('DELETE FROM push_subscriptions WHERE id=$1', [
      subscriptionIds[0],
    ]);
    equal(
      (
        await query('SELECT id FROM push_deliveries WHERE id=ANY($1::uuid[])', [
          deliveryIds,
        ])
      ).rowCount,
      0,
    );
    equal(
      (
        await query('SELECT id FROM notifications WHERE id=$1', [
          notificationIds[1],
        ])
      ).rowCount,
      1,
    );

    console.log(
      `Passed ${checks} database checks; all fixtures will be rolled back.`,
    );
  } finally {
    try {
      await query('ROLLBACK');
    } finally {
      await client.end();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
