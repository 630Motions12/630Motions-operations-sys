import path from 'node:path';
import type { Knex } from 'knex';
import { env } from '../config/env';

const isTsRuntime = __filename.endsWith('.ts');

export function buildKnexConfig(): Knex.Config {
  return {
    client: 'mysql2',
    connection: {
      host: env.database.host,
      port: env.database.port,
      user: env.database.user,
      password: env.database.password,
      database: env.database.database,
      charset: 'utf8mb4',
      timezone: 'Z',
      dateStrings: ['DATE'],
      supportBigNumbers: true,
      bigNumberStrings: false,
      decimalNumbers: true,
    } as unknown as Knex.MySql2ConnectionConfig,
    pool: {
      min: env.database.poolMin,
      max: env.database.poolMax,
      afterCreate: (connection: { query: (sql: string, cb: (error: Error | null) => void) => void }, done: (error: Error | null, connection: unknown) => void) => {
        connection.query("SET time_zone = '+00:00'", (error) => done(error, connection));
      },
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
