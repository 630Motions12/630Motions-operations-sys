import { closeDatabase, db } from '../db/knex';

const checks: { table: string; minimum: number; label: string }[] = [
  { table: 'services', minimum: 7, label: 'service lines' },
  { table: 'checklist_sections', minimum: 50, label: 'checklist sections' },
  { table: 'checklist_items', minimum: 300, label: 'checklist items' },
  { table: 'users', minimum: 1, label: 'user accounts' },
  { table: 'app_settings', minimum: 1, label: 'settings groups' },
];

async function main(): Promise<void> {
  await db.raw('SELECT 1');
  const version = await db.raw('SELECT version() AS version, current_database() AS name');
  const row = (version as unknown as { rows: { version: string; name: string }[] }).rows[0]!;
  console.log(`Connected to PostgreSQL ${row.version}, database "${row.name}".`);

  let failed = false;
  for (const check of checks) {
    try {
      const [{ count }] = (await db(check.table).count({ count: '*' })) as unknown as [{ count: string }];
      const total = Number(count);
      const status = total >= check.minimum ? 'OK  ' : 'LOW ';
      if (total < check.minimum) failed = true;
      console.log(`  [${status}] ${check.table}: ${total} ${check.label}`);
    } catch (error) {
      failed = true;
      console.log(`  [FAIL] ${check.table}: ${(error as Error).message}`);
    }
  }

  const migrations = await db('knex_migrations').orderBy('id');
  console.log(`  Migrations applied: ${migrations.length}`);
  if (failed) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error('Database check failed:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
