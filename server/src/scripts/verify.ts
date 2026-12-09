import request from 'supertest';
import { app } from '../app';
import { closeDatabase, db } from '../db/knex';
import { logger } from '../lib/logger';
import { env } from '../config/env';

interface Step {
  name: string;
  run: () => Promise<string>;
}

const steps: Step[] = [
  {
    name: 'Database connectivity',
    run: async () => {
      await db.raw('SELECT 1');
      const result = await db.raw('SELECT version() AS version, current_database() AS name');
      const row = (result as unknown as { rows: { version: string; name: string }[] }).rows[0]!;
      return `PostgreSQL ${row.version}, database ${row.name}`;
    },
  },
  {
    name: 'Migration history',
    run: async () => {
      const rows = await db('knex_migrations').orderBy('id');
      if (!rows.length) throw new Error('No migrations applied. Run npm run db:migrate.');
      for (const table of ['project_updates', 'task_comments', 'feedback', 'feedback_replies', 'notifications']) {
        if (!(await db.schema.hasTable(table))) throw new Error(`Collaboration table ${table} is missing. Run npm run db:migrate.`);
      }
      return `${rows.length} migrations applied; collaboration tables present`;
    },
  },
  {
    name: 'Checklist structure',
    run: async () => {
      const [services] = (await db('services').count({ count: '*' })) as unknown as [{ count: string }];
      const [sections] = (await db('checklist_sections').count({ count: '*' })) as unknown as [{ count: string }];
      const [items] = (await db('checklist_items').count({ count: '*' })) as unknown as [{ count: string }];
      if (Number(services.count) < 7) throw new Error('Expected seven service lines. Run npm run db:catalog.');
      if (Number(items.count) < 300) throw new Error('Checklist items are missing. Run npm run db:catalog.');
      for (const column of ['report_type', 'submission_date', 'entry_key']) {
        if (!(await db.schema.hasColumn('submissions', column))) throw new Error(`Daily checklist column submissions.${column} is missing.`);
      }
      if (!(await db.schema.hasColumn('submission_responses', 'is_na'))) throw new Error('Checklist N/A column submission_responses.is_na is missing.');
      const uniqueEntry = (await db.raw(
        "SELECT COUNT(*) AS count FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'submissions' AND indexname = 'uq_submissions_entry_key' AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%entry_key%'",
      )) as unknown as { rows: { count: string }[] };
      if (!Number(uniqueEntry.rows[0]?.count)) throw new Error('Unique daily checklist entry key is missing.');
      return `${services.count} services, ${sections.count} sections, ${items.count} items; daily checklist schema verified`;
    },
  },
  {
    name: 'Administrator account',
    run: async () => {
      const admins = (await db('users').where({ role: 'admin', status: 'active' })) as { username: string }[];
      if (!admins.length) throw new Error('No active administrator. Set the INITIAL_ADMIN_* values and run npm run db:setup-admin.');
      return `${admins.length} active administrator(s): ${admins.map((admin) => admin.username).join(', ')}`;
    },
  },
  {
    name: 'API health',
    run: async () => {
      const response = await request(app).get('/api/health');
      if (response.status !== 200) throw new Error(`Health endpoint returned ${response.status}.`);
      return `HTTP ${response.status} in ${response.body?.data?.database?.latencyMs ?? '?'}ms`;
    },
  },
  {
    name: 'Authentication guard',
    run: async () => {
      const response = await request(app).get('/api/dashboard');
      if (response.status !== 401) throw new Error(`Unauthenticated dashboard request returned ${response.status}.`);
      return 'Protected API correctly rejected an unauthenticated request';
    },
  },
];

async function main(): Promise<void> {
  let failures = 0;
  for (const step of steps) {
    const started = Date.now();
    try {
      const detail = await step.run();
      console.log(`  PASS  ${step.name} — ${detail} (${Date.now() - started}ms)`);
    } catch (error) {
      failures += 1;
      console.log(`  FAIL  ${step.name} — ${(error as Error).message}`);
    }
  }
  console.log(failures ? `\nVerification finished with ${failures} failure(s).` : '\nAll verification checks passed.');
  if (failures) process.exitCode = 1;
}

main()
  .catch((error) => {
    logger.error({ err: error }, 'Verification crashed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
