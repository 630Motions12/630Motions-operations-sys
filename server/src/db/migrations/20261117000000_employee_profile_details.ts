import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('employees', (t) => {
    t.date('date_of_birth').nullable();
    t.string('national_id', 40).nullable();
    t.string('address', 255).nullable();
    t.string('emergency_contact_name', 150).nullable();
    t.string('emergency_contact_phone', 50).nullable();
    t.bigInteger('photo_size').unsigned().nullable();
    t.text('photo_data', 'longtext').nullable();
    t.string('cv_file_name', 255).nullable();
    t.string('cv_stored_name', 255).nullable();
    t.datetime('cv_uploaded_at').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('employees', (t) => {
    t.dropColumn('date_of_birth');
    t.dropColumn('national_id');
    t.dropColumn('address');
    t.dropColumn('emergency_contact_name');
    t.dropColumn('emergency_contact_phone');
    t.dropColumn('photo_size');
    t.dropColumn('photo_data');
    t.dropColumn('cv_file_name');
    t.dropColumn('cv_stored_name');
    t.dropColumn('cv_uploaded_at');
  });
}
