import type { Knex } from 'knex';

interface NumberOptions {
  prefix: string;
  withYear?: boolean;
  padding?: number;
}

/**
 * Allocates the next document number atomically.
 * Uses a row lock on document_counters so concurrent requests cannot duplicate a number.
 */
export async function nextDocumentNumber(trx: Knex.Transaction, docType: string, options: NumberOptions): Promise<string> {
  const year = new Date().getUTCFullYear();
  const withYear = options.withYear ?? true;
  const padding = options.padding ?? 4;
  const counterKey = withYear ? `${docType}:${year}` : docType;

  const existing = await trx('document_counters').where({ counter_key: counterKey }).forUpdate().first<{ counter_value: number } | undefined>();

  let nextValue: number;
  if (existing) {
    nextValue = Number(existing.counter_value) + 1;
    await trx('document_counters').where({ counter_key: counterKey }).update({ counter_value: nextValue });
  } else {
    nextValue = 1;
    await trx('document_counters').insert({ counter_key: counterKey, counter_value: nextValue });
  }

  const sequence = String(nextValue).padStart(padding, '0');
  return withYear ? `${options.prefix}-${year}-${sequence}` : `${options.prefix}-${sequence}`;
}

export const documentPrefixes = {
  quotation: 'QUO',
  invoice: 'INV',
  receipt: 'RCP',
  hire: 'HIR',
  employee: 'EMP',
  client: 'CLI',
  project: 'PRJ',
} as const;
