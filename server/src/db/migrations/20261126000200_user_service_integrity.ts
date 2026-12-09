import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  const serviceIds = new Set((await knex('services').pluck('id')).map(String));
  const scopedServiceIds = (await knex('user_services').pluck('service_id')).map(String);
  const orphan = scopedServiceIds.find((serviceId) => !serviceIds.has(serviceId));
  if (orphan) {
    throw new Error(`User service scope references missing service ${orphan}. Repair it before running this migration.`);
  }

  await knex.schema.alterTable('user_services', (table) => {
    table.foreign('service_id', 'fk_user_services_service').references('id').inTable('services').onDelete('CASCADE').onUpdate('CASCADE');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user_services', (table) => table.dropForeign(['service_id'], 'fk_user_services_service'));
}
