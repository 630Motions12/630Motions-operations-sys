import { env } from '../config/env';

export function postgresEnvironment(): NodeJS.ProcessEnv {
  if (env.database.client !== 'pg') throw new Error('PostgreSQL is not the configured database.');
  const url = env.database.url ? new URL(env.database.url) : null;
  return {
    ...process.env,
    PGHOST: env.database.host,
    PGPORT: String(env.database.port),
    PGUSER: env.database.user,
    PGPASSWORD: env.database.password,
    PGDATABASE: env.database.database,
    PGSSLMODE: url?.searchParams.get('sslmode') ?? 'require',
    PGCONNECT_TIMEOUT: '15',
  };
}

export function resolvePostgresExecutable(variableName: string, fallback: string): string {
  return process.env[variableName]?.trim() || fallback;
}
