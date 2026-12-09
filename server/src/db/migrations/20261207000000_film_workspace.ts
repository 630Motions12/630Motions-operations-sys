import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('film_users', (t) => {
    t.bigIncrements('id').primary();
    t.string('username', 254).notNullable().unique();
    t.binary('pass_hash').notNullable();
    t.binary('salt').notNullable();
    t.enu('role', ['admin', 'manager', 'finance', 'production', 'viewer'], { useNative: false, enumName: 'film_user_role' }).notNullable();
    t.boolean('active').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('film_workspace', (t) => {
    t.integer('id').primary();
    t.jsonb('payload').notNullable();
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.integer('version').notNullable().defaultTo(1);
  });

  await knex.schema.createTable('film_audit', (t) => {
    t.bigIncrements('id').primary();
    t.string('username', 254).nullable();
    t.string('action', 120).nullable();
    t.text('record').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['created_at'], 'idx_film_audit_created');
  });

  await knex.schema.createTable('film_report_snapshots', (t) => {
    t.bigIncrements('id').primary();
    t.string('report_type', 120).notNullable();
    t.jsonb('filters').notNullable().defaultTo('{}');
    t.jsonb('payload').notNullable();
    t.string('generated_by', 254).notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('film_ledger_entries', (t) => {
    t.bigIncrements('id').primary();
    t.string('entry_ref', 100).notNullable().unique();
    t.string('project', 190).notNullable();
    t.date('entry_date').notNullable();
    t.string('description', 500).notNullable();
    t.string('debit_account', 190).notNullable();
    t.string('credit_account', 190).notNullable();
    t.bigInteger('amount_minor').notNullable();
    t.string('currency', 3).notNullable().defaultTo('UGX');
    t.string('source_ref', 190).nullable();
    t.string('created_by', 254).notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['project', 'entry_date'], 'idx_film_ledger_project_date');
  });

  await knex.schema.createTable('film_backups', (t) => {
    t.bigIncrements('id').primary();
    t.string('path', 500).notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.string('created_by', 254).notNullable();
  });

  await knex.schema.createTable('film_finance_periods', (t) => {
    t.bigIncrements('id').primary();
    t.string('period', 7).notNullable().unique();
    t.enu('status', ['open', 'closed'], { useNative: false, enumName: 'film_finance_period_status' }).notNullable();
    t.string('closed_by', 254).nullable();
    t.timestamp('closed_at', { useTz: true }).nullable();
  });

  await knex.schema.createTable('film_reconciliations', (t) => {
    t.bigIncrements('id').primary();
    t.string('account_name', 120).notNullable();
    t.string('period', 7).notNullable();
    t.bigInteger('statement_balance_minor').notNullable();
    t.bigInteger('book_balance_minor').notNullable();
    t.bigInteger('difference_minor').notNullable();
    t.enu('status', ['matched', 'unmatched'], { useNative: false, enumName: 'film_reconciliation_status' }).notNullable();
    t.string('created_by', 254).notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  for (const table of [
    'film_reconciliations', 'film_finance_periods', 'film_backups', 'film_ledger_entries',
    'film_report_snapshots', 'film_audit', 'film_workspace', 'film_users',
  ]) await knex.schema.dropTableIfExists(table);
}
