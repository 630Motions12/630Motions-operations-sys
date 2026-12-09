import { app } from './app';
import { env } from './config/env';
import { closeDatabase, db } from './db/knex';
import { logger } from './lib/logger';

async function start(): Promise<void> {
  try {
    await db.raw('SELECT 1');
  } catch (error) {
    logger.error(
      { err: error, host: env.database.host, port: env.database.port, database: env.database.database },
      'Unable to reach PostgreSQL. Check DATABASE_URL and run `npm run db:setup` before starting the server.',
    );
    process.exitCode = 1;
    await closeDatabase();
    return;
  }

  const hasMigrations = await db.schema.hasTable('knex_migrations');
  if (!hasMigrations) {
    logger.warn('The database has no migration history. Run `npm run db:migrate` and `npm run db:catalog`.');
  }

  const server = app.listen(env.port, () => {
    logger.info(
      { port: env.port, environment: env.nodeEnv, clientOrigin: env.clientOrigin, database: env.database.database },
      `630 Motions API listening on http://localhost:${env.port}`,
    );
  });

  server.requestTimeout = 60_000;
  server.headersTimeout = 65_000;

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down gracefully…');
    server.close(async (error) => {
      if (error) logger.error({ err: error }, 'Error closing HTTP server');
      await closeDatabase();
      process.exit(error ? 1 : 0);
    });
    setTimeout(() => {
      logger.error('Forcing shutdown after timeout.');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error({ err: reason }, 'Unhandled promise rejection'));
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    shutdown('uncaughtException');
  });
}

void start();
