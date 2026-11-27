import knex, { type Knex } from 'knex';
import { buildKnexConfig } from './config';

export const db: Knex = knex(buildKnexConfig());

/** Timestamp helpers keep every table consistent (UTC, millisecond precision). */
export const now = (): Date => new Date();

export async function withTransaction<T>(work: (trx: Knex.Transaction) => Promise<T>): Promise<T> {
  const trx = await db.transaction();
  try {
    const result = await work(trx);
    await trx.commit();
    return result;
  } catch (error) {
    await trx.rollback();
    throw error;
  }
}

export async function closeDatabase(): Promise<void> {
  await db.destroy();
}
