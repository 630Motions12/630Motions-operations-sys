import type { Knex } from 'knex';

const CHARSET = 'utf8mb4';
const COLLATE = 'utf8mb4_unicode_ci';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('users', (t) => {
    t.bigIncrements('id');
    t.string('username', 60).notNullable().unique();
    t.string('email', 190).nullable().unique();
    t.string('full_name', 150).notNullable();
    t.string('password_hash', 255).notNullable();
    t.enu('role', ['admin', 'manager', 'staff']).notNullable().defaultTo('staff');
    t.enu('status', ['active', 'inactive']).notNullable().defaultTo('active');
    t.boolean('must_change_password').notNullable().defaultTo(false);
    t.integer('token_version').unsigned().notNullable().defaultTo(0);
    t.datetime('last_login_at').nullable();
    t.datetime('password_changed_at').nullable();
    t.timestamps(true, true);
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('user_services', (t) => {
    t.bigInteger('user_id').unsigned().notNullable();
    t.string('service_id', 30).notNullable();
    t.primary(['user_id', 'service_id']);
    t.foreign('user_id').references('id').inTable('users').onDelete('CASCADE').onUpdate('CASCADE');
  });

  await knex.schema.createTable('refresh_tokens', (t) => {
    t.bigIncrements('id');
    t.bigInteger('user_id').unsigned().notNullable();
    t.string('token_hash', 64).notNullable().unique();
    t.datetime('expires_at').notNullable();
    t.datetime('revoked_at').nullable();
    t.string('ip_address', 45).nullable();
    t.string('user_agent', 255).nullable();
    t.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['user_id', 'expires_at'], 'idx_refresh_user_expiry');
    t.foreign('user_id').references('id').inTable('users').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('services', (t) => {
    t.string('id', 30).primary();
    t.string('name', 120).notNullable();
    t.string('description', 500).notNullable().defaultTo('');
    t.string('accent', 20).notNullable().defaultTo('#C9A227');
    t.integer('display_order').unsigned().notNullable().defaultTo(0);
    t.timestamps(true, true);
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('checklist_sections', (t) => {
    t.string('id', 80).primary();
    t.string('service_id', 30).notNullable();
    t.integer('number').unsigned().notNullable();
    t.string('name', 150).notNullable();
    t.boolean('is_finance').notNullable().defaultTo(false);
    t.integer('display_order').unsigned().notNullable().defaultTo(0);
    t.index(['service_id', 'display_order'], 'idx_sections_service_order');
    t.foreign('service_id').references('id').inTable('services').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('checklist_items', (t) => {
    t.string('id', 100).primary();
    t.string('section_id', 80).notNullable();
    t.string('text', 500).notNullable();
    t.integer('display_order').unsigned().notNullable().defaultTo(0);
    t.index(['section_id', 'display_order'], 'idx_items_section_order');
    t.foreign('section_id').references('id').inTable('checklist_sections').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('submissions', (t) => {
    t.bigIncrements('id');
    t.string('service_id', 30).notNullable();
    t.date('submission_date').notNullable();
    t.enu('status', ['draft', 'submitted']).notNullable().defaultTo('draft');
    t.bigInteger('prepared_by').unsigned().nullable();
    t.string('prepared_name', 150).notNullable().defaultTo('');
    t.string('prepared_role', 150).notNullable().defaultTo('');
    t.json('briefing').nullable();
    t.json('metrics').nullable();
    t.text('notes').nullable();
    t.tinyint('progress_percent').unsigned().notNullable().defaultTo(0);
    t.tinyint('finance_progress_percent').unsigned().notNullable().defaultTo(0);
    t.datetime('submitted_at').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.unique(['service_id', 'submission_date'], 'uq_submission_service_date');
    t.index(['submission_date'], 'idx_submissions_date');
    t.index(['prepared_by'], 'idx_submissions_prepared_by');
    t.foreign('service_id').references('id').inTable('services').onDelete('RESTRICT').onUpdate('CASCADE');
    t.foreign('prepared_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('submission_responses', (t) => {
    t.bigIncrements('id');
    t.bigInteger('submission_id').unsigned().notNullable();
    t.string('item_id', 100).notNullable();
    t.boolean('is_done').notNullable().defaultTo(false);
    t.string('note', 1000).nullable();
    t.unique(['submission_id', 'item_id'], 'uq_response_submission_item');
    t.index(['item_id'], 'idx_responses_item');
    t.foreign('submission_id').references('id').inTable('submissions').onDelete('CASCADE').onUpdate('CASCADE');
    t.foreign('item_id').references('id').inTable('checklist_items').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('app_settings', (t) => {
    t.string('setting_key', 60).primary();
    t.json('setting_value').notNullable();
    t.bigInteger('updated_by').unsigned().nullable();
    t.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    t.foreign('updated_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('document_counters', (t) => {
    t.string('counter_key', 60).primary();
    t.integer('counter_value').unsigned().notNullable().defaultTo(0);
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('audit_events', (t) => {
    t.bigIncrements('id');
    t.datetime('occurred_at').notNullable().defaultTo(knex.fn.now());
    t.bigInteger('actor_user_id').unsigned().nullable();
    t.string('actor_username', 60).notNullable().defaultTo('system');
    t.string('action', 80).notNullable();
    t.string('entity_type', 40).nullable();
    t.string('entity_id', 60).nullable();
    t.json('detail').nullable();
    t.string('ip_address', 45).nullable();
    t.string('user_agent', 255).nullable();
    t.string('request_id', 36).nullable();
    t.index(['occurred_at'], 'idx_audit_occurred');
    t.index(['actor_username'], 'idx_audit_actor');
    t.index(['entity_type', 'entity_id'], 'idx_audit_entity');
    t.index(['action'], 'idx_audit_action');
    t.foreign('actor_user_id').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('audit_events');
  await knex.schema.dropTableIfExists('document_counters');
  await knex.schema.dropTableIfExists('app_settings');
  await knex.schema.dropTableIfExists('submission_responses');
  await knex.schema.dropTableIfExists('submissions');
  await knex.schema.dropTableIfExists('checklist_items');
  await knex.schema.dropTableIfExists('checklist_sections');
  await knex.schema.dropTableIfExists('services');
  await knex.schema.dropTableIfExists('refresh_tokens');
  await knex.schema.dropTableIfExists('user_services');
  await knex.schema.dropTableIfExists('users');
}
