import { db } from '../db/knex';

/** Shared database operations used by HTTP controllers and operational scripts. */
export async function checkDatabaseConnection(): Promise<void> {
  await db.raw('SELECT 1');
}
