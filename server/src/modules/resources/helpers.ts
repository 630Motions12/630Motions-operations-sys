import type { Request } from 'express';
import type { Knex } from 'knex';
import { db } from '../../db/knex';
import { conflict, notFound } from '../../lib/errors';
import { buildMeta, parsePagination, type PageMeta } from '../../lib/http';

export const toCamelKey = (key: string): string => key.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
export const toSnakeKey = (key: string): string => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

export const toDto = (row: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [toCamelKey(key), value instanceof Date ? value.toISOString() : value]),
  );

export const rowsToDto = (rows: Record<string, unknown>[]): Record<string, unknown>[] => rows.map(toDto);

export const toDb = (input: Record<string, unknown>): Record<string, unknown> => {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    output[toSnakeKey(key)] = typeof value === 'boolean' ? (value ? 1 : 0) : value;
  }
  return output;
};

interface ListOptions {
  searchColumns?: string[];
  filters?: Record<string, string>;
  dateRange?: { column: string; fromKey?: string; toKey?: string };
  sortable?: string[];
  defaultSort: { column: string; order: 'asc' | 'desc' }[];
  countColumn: string;
}

export async function paginateQuery<T = Record<string, unknown>>(
  builder: Knex.QueryBuilder,
  req: Request,
  options: ListOptions,
): Promise<{ rows: T[]; meta: PageMeta }> {
  const { page, pageSize, offset } = parsePagination(req.query);
  const search = String(req.query.q ?? '').trim();

  if (search && options.searchColumns?.length) {
    builder.where((nested) => {
      options.searchColumns!.forEach((column, index) => {
        if (index === 0) nested.whereRaw(`${column} LIKE ?`, [`%${search}%`]);
        else nested.orWhereRaw(`${column} LIKE ?`, [`%${search}%`]);
      });
    });
  }

  for (const [param, column] of Object.entries(options.filters ?? {})) {
    const value = req.query[param];
    if (value !== undefined && value !== '') builder.where(column, String(value));
  }

  if (options.dateRange) {
    const fromKey = options.dateRange.fromKey ?? 'from';
    const toKey = options.dateRange.toKey ?? 'to';
    if (req.query[fromKey]) builder.where(options.dateRange.column, '>=', String(req.query[fromKey]));
    if (req.query[toKey]) builder.where(options.dateRange.column, '<=', String(req.query[toKey]));
  }

  const countRow = await builder
    .clone()
    .clearSelect()
    .clearOrder()
    .countDistinct<{ count: string }>({ count: options.countColumn })
    .first();
  const total = Number(countRow?.count ?? 0);

  const requestedSort = String(req.query.sort ?? '');
  const sortable = options.sortable ?? [];
  if (requestedSort && sortable.includes(requestedSort)) {
    builder.orderBy(requestedSort, String(req.query.order) === 'asc' ? 'asc' : 'desc');
  } else {
    for (const sort of options.defaultSort) builder.orderBy(sort.column, sort.order);
  }

  const rows = (await builder.limit(pageSize).offset(offset)) as T[];
  return { rows, meta: buildMeta(page, pageSize, total) };
}

export async function findOrThrow<T = Record<string, unknown>>(table: string, id: number, label = 'Record'): Promise<T> {
  const row = await db(table).where({ id }).first();
  if (!row) throw notFound(`${label} not found.`);
  return row as T;
}

export async function nextCode(
  prefix: string,
  table: string,
  column: string,
  withYear = false,
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const pattern = withYear ? `${prefix}-${year}-%` : `${prefix}-%`;
  const counterKey = `${prefix}:${year}:${table}:${column}`;
  return db.transaction(async (trx) => {
    await trx('document_counters').insert({ counter_key: counterKey, counter_value: 0 }).onConflict('counter_key').ignore();
    const counter = await trx('document_counters').where({ counter_key: counterKey }).forUpdate().first<{ counter_value: number }>();
    const last = await trx(table).where(column, 'like', pattern).orderBy(column, 'desc').first<Record<string, unknown> | undefined>();
    const lastValue = last ? String(last[column]) : '';
    const parsed = Number(lastValue.split('-').pop() ?? 0);
    const lastSequence = Number.isFinite(parsed) ? parsed : 0;
    const next = Math.max(Number(counter?.counter_value ?? 0), lastSequence) + 1;
    await trx('document_counters').where({ counter_key: counterKey }).update({ counter_value: next });
    return withYear
      ? `${prefix}-${year}-${String(next).padStart(4, '0')}`
      : `${prefix}-${String(next).padStart(4, '0')}`;
  });
}

export async function assertReferenced(table: string, id: number | string | null | undefined, label: string): Promise<void> {
  if (id === null || id === undefined) return;
  const row = await db(table).where({ id }).first();
  if (!row) throw conflict(`${label} does not exist.`);
}

export const scopedToServices = (builder: Knex.QueryBuilder, column: string, serviceIds: string[]): void => {
  if (serviceIds.length) builder.whereIn(column, serviceIds);
  else builder.whereRaw('1 = 0');
};
