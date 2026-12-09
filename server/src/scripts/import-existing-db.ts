import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { Pool } from 'pg';

type Row = Record<string, unknown>;

const envPath = path.resolve(__dirname, '../../.env');
const localEnv = dotenv.parse(fs.readFileSync(envPath));
const databaseUrl = localEnv.DATABASE_URL?.trim();
const sqlitePath = path.resolve(__dirname, '../../../film-production-portal/data/fpms.sqlite3');
const excludedCrmTables = new Set(['knex_migrations', 'knex_migrations_lock']);

function quotePg(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function quoteMysql(identifier: string): string {
  return `\`${identifier.replace(/`/g, '``')}\``;
}

function parseJson(value: unknown, field: string): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new Error(`SQLite ${field} contains invalid JSON; import stopped without committing.`);
  }
}

function normalizeForPostgres(value: unknown, dataType: string): unknown {
  if (value == null) return null;
  if (dataType === 'boolean') {
    if (value === true || value === 1 || value === '1' || value === 'true') return true;
    if (value === false || value === 0 || value === '0' || value === 'false') return false;
    throw new Error(`Cannot convert a source value to PostgreSQL boolean.`);
  }
  if ((dataType === 'json' || dataType === 'jsonb') && typeof value === 'string') {
    return parseJson(value, 'JSON column');
  }
  return value;
}

async function insertRows(
  pool: Pool,
  table: string,
  rows: Row[],
  columnTypes: Map<string, string>,
): Promise<void> {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]!);
  if (rows.some((row) => Object.keys(row).join('\0') !== columns.join('\0'))) {
    throw new Error(`Source rows for ${table} have inconsistent columns.`);
  }
  const binds: unknown[] = [];
  const valueGroups = rows.map((row) => `(${columns.map((column) => {
    binds.push(normalizeForPostgres(row[column], columnTypes.get(column) ?? ''));
    return `$${binds.length}`;
  }).join(', ')})`);
  await pool.query(
    `INSERT INTO ${quotePg(table)} (${columns.map(quotePg).join(', ')}) VALUES ${valueGroups.join(', ')}`,
    binds,
  );
}

async function resetSequence(pool: Pool, table: string): Promise<void> {
  const result = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND column_default LIKE 'nextval(%'`,
    [table],
  );
  for (const { column_name: column } of result.rows as Array<{ column_name: string }>) {
    await pool.query(
      `SELECT setval(pg_get_serial_sequence($1, $2), COALESCE(MAX(${quotePg(column)}), 1), COUNT(*) > 0) FROM ${quotePg(table)}`,
      [`public.${table}`, column],
    );
  }
}

function filmRows(sqlite: DatabaseSync, table: string): Row[] {
  return sqlite.prepare(`SELECT * FROM ${quotePg(table)}`).all() as Row[];
}

async function main(): Promise<void> {
  if (!databaseUrl) throw new Error('DATABASE_URL is required in server/.env.');
  if (!localEnv.MYSQL_HOST || !localEnv.MYSQL_USER || !localEnv.MYSQL_DATABASE) {
    throw new Error('The source CRM MySQL settings are missing from server/.env.');
  }
  if (!fs.existsSync(sqlitePath)) throw new Error('The source film SQLite database was not found.');

  const majorVersion = Number(process.versions.node.split('.')[0]);
  if (majorVersion < 22) throw new Error('The one-time SQLite import requires Node.js 22 or newer.');

  const source = await mysql.createConnection({
    host: localEnv.MYSQL_HOST,
    port: Number(localEnv.MYSQL_PORT ?? 3306),
    user: localEnv.MYSQL_USER,
    password: localEnv.MYSQL_PASSWORD,
    database: localEnv.MYSQL_DATABASE,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const target = new Pool({ connectionString: databaseUrl, max: 3 });

  try {
    await source.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const [sourceTableResult] = await source.query(
      `SELECT TABLE_NAME AS name FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY TABLE_NAME`,
    );
    const sourceTables = sourceTableResult as Array<{ name: string }>;
    const crmTables = sourceTables.map(({ name }) => name).filter((name) => !excludedCrmTables.has(name));
    const targetColumns = await target.query(
      `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    const targetColumnTypes = new Map<string, Map<string, string>>();
    for (const column of targetColumns.rows as Array<{ table_name: string; column_name: string; data_type: string }>) {
      const tableColumns = targetColumnTypes.get(column.table_name) ?? new Map<string, string>();
      tableColumns.set(column.column_name, column.data_type);
      targetColumnTypes.set(column.table_name, tableColumns);
    }

    for (const table of crmTables) {
      const [sourceColumnResult] = await source.query(
        `SELECT COLUMN_NAME AS name FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = ? ORDER BY ORDINAL_POSITION`,
        [table],
      );
      const sourceColumns = sourceColumnResult as Array<{ name: string }>;
      const destination = targetColumnTypes.get(table);
      if (!destination) throw new Error(`PostgreSQL table ${table} is missing; run npm run db:migrate first.`);
      const missing = sourceColumns.map(({ name }) => name).filter((name) => !destination.has(name));
      if (missing.length) throw new Error(`PostgreSQL table ${table} lacks source columns: ${missing.join(', ')}.`);
    }

    const sqliteTables = sqlite.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
    ).all() as Array<{ name: string }>;
    const filmTableNames = [
      'users', 'workspace', 'audit', 'backups', 'finance_periods', 'ledger_entries',
      'reconciliations', 'report_snapshots',
    ];
    const missingSqliteTables = filmTableNames.filter((name) => !sqliteTables.some((row) => row.name === name));
    if (missingSqliteTables.length) throw new Error(`Film SQLite tables are missing: ${missingSqliteTables.join(', ')}.`);
    const filmTargetNames = [
      'film_users', 'film_workspace', 'film_audit', 'film_backups', 'film_finance_periods',
      'film_ledger_entries', 'film_reconciliations', 'film_report_snapshots',
    ];
    for (const table of filmTargetNames) {
      if (!targetColumnTypes.has(table)) throw new Error(`PostgreSQL table ${table} is missing; run npm run db:migrate first.`);
    }

    const existingRows = await target.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    for (const { table_name: table } of existingRows.rows as Array<{ table_name: string }>) {
      if (excludedCrmTables.has(table)) continue;
      const count = await target.query(`SELECT COUNT(*)::int AS n FROM ${quotePg(table)}`);
      if (Number(count.rows[0].n) !== 0) {
        throw new Error(`Target table ${table} is not empty; no existing target records were changed.`);
      }
    }

    const foreignKeys = await target.query(
      `SELECT tc.table_name, ccu.table_name AS referenced_table
       FROM information_schema.table_constraints tc
       JOIN information_schema.constraint_column_usage ccu
         ON tc.constraint_name = ccu.constraint_name AND tc.constraint_schema = ccu.constraint_schema
       WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'`,
    );
    const pending = new Set(crmTables);
    const dependencies = new Map(crmTables.map((table) => [table, new Set<string>()]));
    for (const row of foreignKeys.rows as Array<{ table_name: string; referenced_table: string }>) {
      if (dependencies.has(row.table_name) && pending.has(row.referenced_table) && row.table_name !== row.referenced_table) {
        dependencies.get(row.table_name)!.add(row.referenced_table);
      }
    }
    const orderedTables: string[] = [];
    while (pending.size) {
      const ready = [...pending].filter((table) => [...dependencies.get(table)!].every((dependency) => !pending.has(dependency)));
      if (!ready.length) throw new Error('CRM table foreign keys contain a cycle; import stopped before writing data.');
      for (const table of ready) {
        pending.delete(table);
        orderedTables.push(table);
      }
    }

    await target.query('BEGIN');
    const imported: Record<string, number> = {};
    for (const table of orderedTables) {
      const [sourceRows] = await source.query(`SELECT * FROM ${quoteMysql(table)}`);
      const rows = sourceRows as Row[];
      await insertRows(target, table, rows, targetColumnTypes.get(table)!);
      imported[table] = rows.length;
      await resetSequence(target, table);
    }

    const filmUsers = filmRows(sqlite, 'users').map((row) => ({
      id: row.id,
      username: row.username,
      pass_hash: row.pass_hash,
      salt: row.salt,
      role: row.role,
      active: Number(row.active) === 1,
      created_at: row.created,
    }));
    const workspace = filmRows(sqlite, 'workspace').map((row) => ({
      id: row.id,
      payload: parseJson(row.payload, 'workspace.payload'),
      updated_at: row.updated,
      version: row.version,
    }));
    const audits = filmRows(sqlite, 'audit').map((row) => ({
      id: row.id, username: row.username, action: row.action, record: row.record, created_at: row.created,
    }));
    const backups = filmRows(sqlite, 'backups').map((row) => ({
      id: row.id, path: row.path, created_at: row.created, created_by: row.created_by,
    }));
    const financePeriods = filmRows(sqlite, 'finance_periods').map((row) => ({
      id: row.id, period: row.period, status: row.status, closed_by: row.closed_by, closed_at: row.closed_at,
    }));
    const ledgerEntries = filmRows(sqlite, 'ledger_entries').map((row) => ({
      id: row.id, entry_ref: row.entry_ref, project: row.project, entry_date: row.entry_date,
      description: row.description, debit_account: row.debit_account, credit_account: row.credit_account,
      amount_minor: row.amount_minor, currency: row.currency, source_ref: row.source_ref,
      created_by: row.created_by, created_at: row.created,
    }));
    const reconciliations = filmRows(sqlite, 'reconciliations').map((row) => ({
      id: row.id, account_name: row.account_name, period: row.period,
      statement_balance_minor: row.statement_balance_minor, book_balance_minor: row.book_balance_minor,
      difference_minor: row.difference_minor, status: row.status, created_by: row.created_by, created_at: row.created,
    }));
    const reports = filmRows(sqlite, 'report_snapshots').map((row) => ({
      id: row.id, report_type: row.report_type, filters: parseJson(row.filters, 'report_snapshots.filters'),
      payload: parseJson(row.payload, 'report_snapshots.payload'), generated_by: row.generated_by,
      created_at: row.created,
    }));
    const filmRowsByTarget: Record<string, Row[]> = {
      film_users: filmUsers,
      film_workspace: workspace,
      film_audit: audits,
      film_backups: backups,
      film_finance_periods: financePeriods,
      film_ledger_entries: ledgerEntries,
      film_reconciliations: reconciliations,
      film_report_snapshots: reports,
    };
    for (const [table, rows] of Object.entries(filmRowsByTarget)) {
      await insertRows(target, table, rows, targetColumnTypes.get(table)!);
      imported[table] = rows.length;
      await resetSequence(target, table);
    }

    for (const [table, expected] of Object.entries(imported)) {
      const result = await target.query(`SELECT COUNT(*)::int AS n FROM ${quotePg(table)}`);
      const actual = Number(result.rows[0].n);
      if (actual !== expected) throw new Error(`Count verification failed for ${table} (${actual} != ${expected}).`);
    }
    await target.query('COMMIT');
    console.log(`Imported ${Object.values(imported).reduce((sum, count) => sum + count, 0)} rows across ${Object.keys(imported).length} CRM and film tables.`);
    for (const [table, count] of Object.entries(imported)) console.log(`  ${table}: ${count}`);
  } catch (error) {
    await target.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    sqlite.close();
    await source.rollback().catch(() => undefined);
    await source.end();
    await target.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Existing data import failed: ${message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[database URL]')}`);
  process.exitCode = 1;
});
