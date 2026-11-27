import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { parseBody } from '../../lib/validation';
import { requireAdmin, requireAuth } from '../../middleware/auth.middleware';
import { parseJson } from '../../lib/json';
import {
  companySettingsSchema,
  currencySchema,
  defaultCompanySettings,
  defaultPayrollSettings,
  getCompanySettings,
  getPayrollSettings,
  payrollSettingsSchema,
  saveSetting,
  type CompanySettings,
  type PayrollSettings,
} from './settings.service';

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

const checklistSchema = z.object({
  currency: currencySchema.default('UGX'),
  briefing: z.array(z.record(z.string(), z.unknown())).max(20),
  metrics: z.array(z.record(z.string(), z.unknown())).max(20),
});

settingsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [company, payroll, checklistRow] = await Promise.all([
      getCompanySettings(),
      getPayrollSettings(),
      db('app_settings').where({ setting_key: 'checklist' }).first<{ setting_value: unknown } | undefined>(),
    ]);
    const checklist = parseJson<{ currency?: string; briefing?: unknown[]; metrics?: unknown[] }>(checklistRow?.setting_value, {});
    res.json({
      data: {
        company,
        payroll,
        checklist: {
          currency: checklist.currency ?? company.currency,
          briefing: checklist.briefing ?? [],
          metrics: checklist.metrics ?? [],
        },
      },
    });
  }),
);

settingsRouter.put(
  '/company',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parseBody(companySettingsSchema, req.body);
    const saved = await saveSetting<CompanySettings>('company', { ...defaultCompanySettings, ...body }, req.user!, req);
    res.json({ data: saved });
  }),
);

settingsRouter.put(
  '/payroll',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parseBody(payrollSettingsSchema, req.body);
    const saved = await saveSetting<PayrollSettings>('payroll', { ...defaultPayrollSettings, ...body }, req.user!, req);
    res.json({ data: saved });
  }),
);

settingsRouter.put(
  '/checklist',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parseBody(checklistSchema, req.body);
    const saved = await saveSetting('checklist', body, req.user!, req);
    res.json({ data: saved });
  }),
);
