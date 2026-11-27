import mysql from 'mysql2/promise';
import knex from 'knex';
import { env } from '../config/env';
import { buildKnexConfig } from '../db/config';

async function ensureDatabase(): Promise<void> {
  const database = env.database.database;
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Unsafe database name: ${database}`);
  const connection = await mysql.createConnection({
    host: env.database.host,
    port: env.database.port,
    user: env.database.user,
    password: env.database.password,
    multipleStatements: false,
  });
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    console.log(`Database "${database}" is present.`);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'ER_DBACCESS_DENIED_ERROR' || code === 'ER_ACCESS_DENIED_ERROR') {
      console.warn(`Could not create "${database}" automatically (${code}). Create it manually and re-run the migration.`);
      return;
    }
    throw error;
  } finally {
    await connection.end();
  }
}

async function main(): Promise<void> {
  await ensureDatabase();
  const instance = knex(buildKnexConfig());
  try {
    const [batch, applied] = await instance.migrate.latest();
    if (!applied.length) console.log(`Schema is up to date (batch ${batch}).`);
    else {
      console.log(`Applied ${applied.length} migration(s) in batch ${batch}:`);
      for (const file of applied) console.log(`  - ${file}`);
    }
  } finally {
    await instance.destroy();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exitCode = 1;
});
