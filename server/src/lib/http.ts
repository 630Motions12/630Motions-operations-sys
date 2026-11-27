import type { Request } from 'express';

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ListResult<T> {
  rows: T[];
  meta: PageMeta;
}

export const parsePagination = (query: Request['query'], defaultPageSize = 25): { page: number; pageSize: number; offset: number } => {
  const page = Math.max(1, Number.parseInt(String(query.page ?? '1'), 10) || 1);
  const requested = Number.parseInt(String(query.pageSize ?? defaultPageSize), 10) || defaultPageSize;
  const pageSize = Math.min(200, Math.max(1, requested));
  return { page, pageSize, offset: (page - 1) * pageSize };
};

export const buildMeta = (page: number, pageSize: number, total: number): PageMeta => ({
  page,
  pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / pageSize)),
});

export const toNumber = (value: unknown, fallback = 0): number => {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export const toBoolean = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true';

export const csvEscape = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (headers: string[], rows: unknown[][]): string =>
  [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
