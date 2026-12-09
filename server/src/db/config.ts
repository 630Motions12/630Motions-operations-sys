import path from 'node:path';
import type { Knex } from 'knex';
import { env } from '../config/env';

const isTsRuntime = __filename.endsWith('.ts');

export function buildKnexConfig(): Knex.Config {
  return {
    client: 'pg',
    connection: env.database.url,
    pool: {
      min: env.database.poolMin,
      max: env.database.poolMax,
    },
    migrations: {
      directory: path.join(__dirname, 'migrations'),
      extension: isTsRuntime ? 'ts' : 'js',
      tableName: 'knex_migrations',
      disableTransactions: false,
    },
    seeds: {
      directory: path.join(__dirname, 'seeds'),
      extension: isTsRuntime ? 'ts' : 'js',
    },
  };
}
