import type { Request } from 'express';
import type { Knex } from 'knex';
import { z } from 'zod';
import { db } from '../../db/knex';
import { recordAudit } from '../../lib/audit';
import { parseJson } from '../../lib/json';
import type { AuthUser } from '../../types/auth';

export interface CompanySettings {
  name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  tin: string;
  currency: string;
  invoiceTerms: string;
  quotationTerms: string;
  receiptFooter: string;
}

export interface PayrollSettings {
  currency: string;
  nssfEmployeeRate: number;
  nssfEmployerRate: number;
  autoCalculate: boolean;
  note: string;
}

export const defaultCompanySettings: CompanySettings = {
  name: '630 MOTIONS',
  address: '',
  phone: '',
  email: '',
  website: '',
  tin: '',
  currency: 'UGX',
  invoiceTerms: '',
  quotationTerms: '',
  receiptFooter: '',
};

export const defaultPayrollSettings: PayrollSettings = {
  currency: 'UGX',
  nssfEmployeeRate: 5,
  nssfEmployerRate: 10,
  autoCalculate: false,
  note: 'PAYE and NSSF rates are configurable references. Confirm current URA/NSSF guidance with your accountant before processing statutory payroll.',
};

export const currencySchema = z.string().trim().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code.').refine((value) => {
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: value }).format(0);
    return true;
  } catch {
    return false;
  }
}, 'Enter a supported currency code.');

export const companySettingsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().max(255).default(''),
  phone: z.string().trim().max(50).default(''),
  email: z.string().trim().email().or(z.literal('')).default(''),
  website: z.string().trim().max(120).default(''),
  tin: z.string().trim().max(40).default(''),
  currency: currencySchema.default('UGX'),
  invoiceTerms: z.string().trim().max(1000).default(''),
  quotationTerms: z.string().trim().max(1000).default(''),
  receiptFooter: z.string().trim().max(500).default(''),
});

export const payrollSettingsSchema = z.object({
  currency: currencySchema.default('UGX'),
  nssfEmployeeRate: z.coerce.number().min(0).max(100),
  nssfEmployerRate: z.coerce.number().min(0).max(100),
  autoCalculate: z.boolean().default(false),
  note: z.string().trim().max(1000).default(''),
});

async function getSetting<T extends object>(
  key: string,
  fallback: T,
  schema: z.ZodType<T>,
  connection: Knex = db,
): Promise<T> {
  const row = await connection('app_settings').where({ setting_key: key }).first<{ setting_value: unknown } | undefined>();
  if (!row) return fallback;
  const merged = { ...fallback, ...parseJson<Record<string, unknown>>(row.setting_value, {}) };
  const parsed = schema.safeParse(merged);
  return parsed.success ? parsed.data : fallback;
}

export const getCompanySettings = (connection?: Knex): Promise<CompanySettings> =>
  getSetting('company', defaultCompanySettings, companySettingsSchema, connection);
export const getPayrollSettings = (connection?: Knex): Promise<PayrollSettings> =>
  getSetting('payroll', defaultPayrollSettings, payrollSettingsSchema, connection);

export async function saveSetting<T extends object>(key: string, value: T, actor: AuthUser, request?: Request): Promise<T> {
  await db('app_settings')
    .insert({ setting_key: key, setting_value: JSON.stringify(value), updated_by: actor.id, updated_at: new Date() })
    .onConflict('setting_key')
    .merge({ setting_value: JSON.stringify(value), updated_by: actor.id, updated_at: new Date() });
  await recordAudit({ action: `settings.${key}.updated`, entityType: 'settings', entityId: key, actor, request, detail: value as Record<string, unknown> });
  return value;
}
