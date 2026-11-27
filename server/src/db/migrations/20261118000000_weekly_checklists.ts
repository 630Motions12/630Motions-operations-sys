import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // The composite unique index backs the service_id foreign key, so a standalone index must exist before dropping it.
  await knex.schema.alterTable('submissions', (t) => {
    t.index(['service_id'], 'idx_submissions_service');
  });

  await knex.schema.alterTable('submissions', (t) => {
    t.dropUnique(['service_id', 'submission_date'], 'uq_submission_service_date');
    t.dropIndex(['submission_date'], 'idx_submissions_date');
  });

  await knex.schema.alterTable('submissions', (t) => {
    t.renameColumn('submission_date', 'week_start');
  });

  await knex.schema.alterTable('submissions', (t) => {
    t.unique(['service_id', 'week_start'], { indexName: 'uq_submission_service_week' });
    t.index(['week_start'], 'idx_submissions_week');
  });

  await knex.schema.alterTable('submissions', (t) => {
    t.dropIndex(['service_id'], 'idx_submissions_service');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('submissions', (t) => {
    t.index(['service_id'], 'idx_submissions_service');
  });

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

  await knex.schema.alterTable('submissions', (t) => {
    t.dropIndex(['service_id'], 'idx_submissions_service');
  });
}
