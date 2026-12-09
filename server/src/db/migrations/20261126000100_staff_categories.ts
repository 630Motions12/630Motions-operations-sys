import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('users', (t) => {
    t.enu('staff_category', ['partnership', 'business_development']).nullable();
    t.index(['role', 'staff_category'], 'idx_users_role_staff_category');
  });
  await knex.raw("ALTER TABLE users ADD CONSTRAINT chk_users_staff_category CHECK (role = 'staff' OR staff_category IS NULL)");
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE users DROP CONSTRAINT chk_users_staff_category');
  await knex.schema.alterTable('users', (t) => {
    t.dropIndex(['role', 'staff_category'], 'idx_users_role_staff_category');
    t.dropColumn('staff_category');
  });
}
