import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('submissions', (t) => {
    t.index('service_id', 'idx_submissions_service');
    t.enu('report_type', ['daily', 'weekly'], { useNative: false, enumName: 'report_type' }).notNullable().defaultTo('weekly');
    t.date('submission_date').nullable();
    t.string('entry_key', 120).nullable();
  });

  await knex('submissions').update({
    entry_key: knex.raw("CONCAT('weekly:', service_id, ':', week_start)"),
  });
  await knex.schema.alterTable('submissions', (t) => {
    t.string('entry_key', 120).notNullable().alter();
  });
  await knex.schema.alterTable('submissions', (t) => {
    t.dropUnique(['service_id', 'week_start'], 'uq_submission_service_week');
    t.unique('entry_key', { indexName: 'uq_submissions_entry_key' });
    t.index(['report_type', 'week_start', 'prepared_by'], 'idx_submissions_staff_week');
    t.index(['report_type', 'submission_date'], 'idx_submissions_daily_date');
  });
  await knex.raw(
    'ALTER TABLE submissions ADD CONSTRAINT chk_submissions_period CHECK ((report_type = \'weekly\' AND submission_date IS NULL) OR (report_type = \'daily\' AND submission_date IS NOT NULL))',
  );

  await knex.schema.alterTable('submission_responses', (t) => {
    t.boolean('is_na').notNullable().defaultTo(false);
  });
  await knex.raw(
    'ALTER TABLE submission_responses ADD CONSTRAINT chk_submission_response_state CHECK (NOT (is_done AND is_na))',
  );
}

export async function down(knex: Knex): Promise<void> {
  const daily = await knex('submissions').where({ report_type: 'daily' }).first<{ id: number }>();
  if (daily) throw new Error('Daily staff checklists exist. Export or remove them before rolling back this migration.');

  await knex.raw('ALTER TABLE submission_responses DROP CONSTRAINT chk_submission_response_state');
  await knex.schema.alterTable('submission_responses', (t) => {
    t.dropColumn('is_na');
  });

  await knex.raw('ALTER TABLE submissions DROP CONSTRAINT chk_submissions_period');
  await knex.schema.alterTable('submissions', (t) => {
    t.dropIndex(['report_type', 'week_start', 'prepared_by'], 'idx_submissions_staff_week');
    t.dropIndex(['report_type', 'submission_date'], 'idx_submissions_daily_date');
    t.dropUnique(['entry_key'], 'uq_submissions_entry_key');
    t.unique(['service_id', 'week_start'], { indexName: 'uq_submission_service_week' });
    t.dropIndex('service_id', 'idx_submissions_service');
    t.dropColumn('entry_key');
    t.dropColumn('submission_date');
    t.dropColumn('report_type');
  });
}
