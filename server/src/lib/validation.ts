import { z } from 'zod';
import { unprocessable } from './errors';

export const zId = z.coerce.number().int().positive();

export const zDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
  .refine((value) => {
    const parsed = Date.parse(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
  }, 'Enter a real calendar date.');

export const zOptionalDate = z.preprocess((value) => (value === '' ? null : value), zDate.nullable().optional());

export const zMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM format.');

export const zTime = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour) format.');

export const zOptionalTime = z.preprocess((value) => (value === '' ? null : value), zTime.nullable().optional());

export const zMoney = z.coerce.number().finite().min(0).max(1_000_000_000_000);

export const zOptionalMoney = z.preprocess(
  (value) => (value === '' ? null : value),
  zMoney.nullable().optional(),
);

export const zText = (max: number) => z.string().trim().max(max);
export const zOptionalText = (max: number) =>
  z.preprocess((value) => (value === '' ? null : value), z.string().trim().max(max).nullable().optional());

export const zEmail = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().trim().email('Enter a valid email address.').max(190).nullable().optional(),
);

export const zPhone = zOptionalText(50);

export const zBoolean = z.preprocess((value) => {
  if (value === 'true' || value === '1' || value === 1 || value === true) return true;
  if (value === 'false' || value === '0' || value === 0 || value === false || value === undefined || value === null || value === '') return false;
  return value;
}, z.boolean());

export function parseBody<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const flattened = result.error.flatten();
    const first = result.error.issues[0];
    throw unprocessable(first ? `${first.path.join('.') || 'Request'}: ${first.message}` : 'Invalid request payload.', flattened);
  }
  return result.data;
}

export function parseQuery<T extends z.ZodTypeAny>(schema: T, query: unknown): z.infer<T> {
  const result = schema.safeParse(query ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    throw unprocessable(first ? `${first.path.join('.')}: ${first.message}` : 'Invalid query parameters.');
  }
  return result.data;
}
