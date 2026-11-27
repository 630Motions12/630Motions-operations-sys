import type { Knex } from 'knex';

const addServiceIndex = (knex: Knex) =>
  knex.schema.alterTable('submissions', (t) => {
    t.index(['service_id'], 'idx_submissions_service_tmp');
  });

const dropServiceIndex = (knex: Knex) =>
  knex.schema.alterTable('submissions', (t) => {
    t.dropIndex(['service_id'], 'idx_submissions_service_tmp');
  });

export async function up(knex: Knex): Promise<void> {
  await knex('users').where({ role: 'head' }).update({ role: 'staff' });
  await knex('users').where({ role: 'ceo' }).update({ role: 'admin' });
  await knex.schema.alterTable('users', (t) => {
    t.enu('role', ['admin', 'manager', 'staff']).notNullable().defaultTo('staff').alter();
  });

  await addServiceIndex(knex);
  await knex.schema.alterTable('submissions', (t) => {
    t.dropUnique(['service_id', 'submission_date'], 'uq_submission_service_date');
    t.dropIndex(['submission_date'], 'idx_submissions_date');
  });
  await knex('submissions').update({
    submission_date: knex.raw('DATE_SUB(submission_date, INTERVAL WEEKDAY(submission_date) DAY)'),
  });

  const duplicate = await knex('submissions')
    .select('service_id')
    .groupBy('service_id', 'submission_date')
    .havingRaw('COUNT(*) > 1')
    .first<{ service_id: string }>();
  if (duplicate) {
    throw new Error(`Multiple daily submissions exist for ${duplicate.service_id} in one week. Consolidate them before running this migration.`);
  }

  await knex.schema.alterTable('submissions', (t) => {
    t.renameColumn('submission_date', 'week_start');
  });
  await knex.schema.alterTable('submissions', (t) => {
    t.unique(['service_id', 'week_start'], { indexName: 'uq_submission_service_week' });
    t.index(['week_start'], 'idx_submissions_week');
  });
  await dropServiceIndex(knex);
}

export async function down(knex: Knex): Promise<void> {
  await addServiceIndex(knex);
  await knex.schema.alterTable('submissions', (t) => {
    t.dropUnique(['service_id', 'week_start'], 'uq_submission_service_week');
    t.dropIndex(['week_start'], 'idx_submissions_week');
  });
  await knex.schema.alterTable('submissions', (t) => {
    t.renameColumn('week_start', 'submission_date');
  });
  await knex.schema.alterTable('submissions', (t) => {
    t.unique(['service_id', 'submission_date'], { indexName: 'uq_submission_service_date' });
    t.index(['submission_date'], 'idx_submissions_date');
  });
  await dropServiceIndex(knex);

  await knex.schema.alterTable('users', (t) => {
    t.enu('role', ['admin', 'manager', 'head', 'ceo', 'staff']).notNullable().defaultTo('staff').alter();
  });
}
