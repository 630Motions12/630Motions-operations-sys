import type { Knex } from 'knex';

const CHARSET = 'utf8mb4';
const COLLATE = 'utf8mb4_unicode_ci';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('projects', (t) => {
    t.boolean('public_link_enabled').notNullable().defaultTo(false);
    t.string('public_token_hash', 64).nullable().unique();
    t.datetime('public_link_created_at').nullable();
    t.datetime('public_link_rotated_at').nullable();
  });

  await knex.schema.createTable('project_updates', (t) => {
    t.bigIncrements('id');
    t.bigInteger('project_id').unsigned().notNullable();
    t.bigInteger('author_id').unsigned().notNullable();
    t.string('title', 160).notNullable();
    t.text('message').notNullable();
    t.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['project_id', 'created_at'], 'idx_project_updates_project');
    t.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE').onUpdate('CASCADE');
    t.foreign('author_id').references('id').inTable('users').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('task_comments', (t) => {
    t.bigIncrements('id');
    t.bigInteger('task_id').unsigned().notNullable();
    t.bigInteger('author_id').unsigned().notNullable();
    t.text('message').notNullable();
    t.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['task_id', 'created_at'], 'idx_task_comments_task');
    t.foreign('task_id').references('id').inTable('tasks').onDelete('CASCADE').onUpdate('CASCADE');
    t.foreign('author_id').references('id').inTable('users').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('feedback', (t) => {
    t.bigIncrements('id');
    t.bigInteger('project_id').unsigned().notNullable();
    t.string('submitter_name', 150).notNullable();
    t.string('submitter_email', 190).nullable();
    t.enu('category', ['General', 'Delivery', 'Quality', 'Communication', 'Other']).notNullable().defaultTo('General');
    t.tinyint('rating').unsigned().nullable();
    t.text('message').notNullable();
    t.enu('status', ['new', 'in_review', 'resolved']).notNullable().defaultTo('new');
    t.bigInteger('assigned_to_user_id').unsigned().nullable();
    t.datetime('resolved_at').nullable();
    t.bigInteger('resolved_by').unsigned().nullable();
    t.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    t.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    t.index(['status', 'created_at'], 'idx_feedback_status');
    t.index(['project_id', 'created_at'], 'idx_feedback_project');
    t.index(['assigned_to_user_id'], 'idx_feedback_assignee');
    t.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE').onUpdate('CASCADE');
    t.foreign('assigned_to_user_id').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('resolved_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('feedback_replies', (t) => {
    t.bigIncrements('id');
    t.bigInteger('feedback_id').unsigned().notNullable();
    t.bigInteger('author_id').unsigned().notNullable();
    t.text('message').notNullable();
    t.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['feedback_id', 'created_at'], 'idx_feedback_replies_item');
    t.foreign('feedback_id').references('id').inTable('feedback').onDelete('CASCADE').onUpdate('CASCADE');
    t.foreign('author_id').references('id').inTable('users').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('notifications', (t) => {
    t.bigIncrements('id');
    t.bigInteger('user_id').unsigned().notNullable();
    t.string('type', 40).notNullable();
    t.string('title', 160).notNullable();
    t.string('message', 500).notNullable();
    t.string('entity_type', 30).notNullable();
    t.string('entity_id', 60).notNullable();
    t.datetime('read_at').nullable();
    t.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['user_id', 'read_at', 'created_at'], 'idx_notifications_user');
    t.foreign('user_id').references('id').inTable('users').onDelete('CASCADE').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.raw('ALTER TABLE feedback ADD CONSTRAINT chk_feedback_rating CHECK (rating IS NULL OR rating BETWEEN 1 AND 5)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('notifications');
  await knex.schema.dropTableIfExists('feedback_replies');
  await knex.schema.dropTableIfExists('feedback');
  await knex.schema.dropTableIfExists('task_comments');
  await knex.schema.dropTableIfExists('project_updates');
  await knex.schema.alterTable('projects', (t) => {
    t.dropColumn('public_link_rotated_at');
    t.dropColumn('public_link_created_at');
    t.dropColumn('public_token_hash');
    t.dropColumn('public_link_enabled');
  });
}
