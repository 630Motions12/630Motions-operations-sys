import type { Knex } from 'knex';

interface ColumnCollation {
  CHARACTER_SET_NAME: string;
  COLLATION_NAME: string;
}

async function columnCollation(knex: Knex, table: string, column: string): Promise<ColumnCollation> {
  const result = await knex.raw(`
    SELECT CHARACTER_SET_NAME, COLLATION_NAME
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?
  `, [table, column]);
  const row = (result as unknown as [ColumnCollation[]])[0]?.[0];
  if (!row) throw new Error(`Column ${table}.${column} was not found.`);
  return row;
}

export async function up(knex: Knex): Promise<void> {
  const serviceIds = new Set((await knex('services').pluck('id')).map(String));
  const scopedServiceIds = (await knex('user_services').pluck('service_id')).map(String);
  const orphan = scopedServiceIds.find((serviceId) => !serviceIds.has(serviceId));
  if (orphan) {
    throw new Error(`User service scope references missing service ${orphan}. Repair it before running this migration.`);
  }

  const service = await columnCollation(knex, 'services', 'id');
  const scope = await columnCollation(knex, 'user_services', 'service_id');
  if (!/^[A-Za-z0-9_]+$/.test(service.CHARACTER_SET_NAME) || !/^[A-Za-z0-9_]+$/.test(service.COLLATION_NAME)) {
    throw new Error('Unsupported service column character set.');
  }
  if (service.CHARACTER_SET_NAME !== scope.CHARACTER_SET_NAME || service.COLLATION_NAME !== scope.COLLATION_NAME) {
    await knex.raw(`
      ALTER TABLE user_services
      MODIFY service_id VARCHAR(30) CHARACTER SET ${service.CHARACTER_SET_NAME} COLLATE ${service.COLLATION_NAME} NOT NULL
    `);
  }
  await knex.raw(`
    ALTER TABLE user_services
    ADD CONSTRAINT fk_user_services_service
    FOREIGN KEY (service_id) REFERENCES services(id)
    ON DELETE CASCADE ON UPDATE CASCADE
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE user_services DROP FOREIGN KEY fk_user_services_service');
  await knex.raw(`
    ALTER TABLE user_services
    MODIFY service_id VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL
  `);
}
