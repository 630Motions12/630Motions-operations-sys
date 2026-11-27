import { Router, type Request } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { buildMeta, parsePagination } from '../../lib/http';
import { parseJson } from '../../lib/json';
import { parseBody, parseQuery, zDate } from '../../lib/validation';
import { currentWeekStart, endOfWeek, isoDate, startOfWeek } from '../../lib/week';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { isManager, roleLabel, type AuthUser } from '../../types/auth';
import { buildWeeklySummaries, notifyCompletedStaffWeek } from './checklists.service';
import { getCompanySettings } from '../settings/settings.service';

export const checklistsRouter = Router();
checklistsRouter.use(requireAuth);

interface SubmissionRow {
  id: number;
  service_id: string;
  report_type: 'daily' | 'weekly';
  week_start: string;
  submission_date: string | null;
  entry_key: string;
  status: 'draft' | 'submitted';
  prepared_by: number | null;
  prepared_name: string;
  prepared_role: string;
  briefing: unknown;
  metrics: unknown;
  notes: string | null;
  progress_percent: number;
  finance_progress_percent: number;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  service_name?: string;
}

const serviceAccess = (user: AuthUser, serviceId: string): boolean => isManager(user) || user.serviceIds.includes(serviceId);

async function loadStructure(serviceId?: string) {
  const servicesQuery = db('services').orderBy('display_order');
  if (serviceId) servicesQuery.where({ id: serviceId });
  const services = await servicesQuery;
  const serviceIds = services.map((service) => service.id);
  const sections = serviceIds.length
    ? await db('checklist_sections').whereIn('service_id', serviceIds).orderBy([{ column: 'service_id' }, { column: 'display_order' }])
    : [];
  const sectionIds = sections.map((section) => section.id);
  const items = sectionIds.length
    ? await db('checklist_items').whereIn('section_id', sectionIds).orderBy([{ column: 'section_id' }, { column: 'display_order' }])
    : [];
  const itemsBySection = new Map<string, unknown[]>();
  for (const item of items) {
    const list = itemsBySection.get(item.section_id) ?? [];
    list.push({ id: item.id, text: item.text, order: item.display_order });
    itemsBySection.set(item.section_id, list);
  }
  const sectionsByService = new Map<string, unknown[]>();
  for (const section of sections) {
    const list = sectionsByService.get(section.service_id) ?? [];
    list.push({
      id: section.id,
      number: section.number,
      name: section.name,
      isFinance: Boolean(section.is_finance),
      order: section.display_order,
      items: itemsBySection.get(section.id) ?? [],
    });
    sectionsByService.set(section.service_id, list);
  }
  return services.map((service) => ({
    id: service.id,
    name: service.name,
    description: service.description,
    accent: service.accent,
    sections: sectionsByService.get(service.id) ?? [],
  }));
}

const presentSubmission = (row: SubmissionRow) => ({
  id: row.id,
  serviceId: row.service_id,
  serviceName: row.service_name,
  reportType: row.report_type,
  date: row.submission_date,
  weekStart: row.week_start,
  weekEnd: endOfWeek(row.week_start),
  status: row.status,
  preparedBy: row.prepared_by,
  preparedName: row.prepared_name,
  preparedRole: row.prepared_role,
  briefing: parseJson<Record<string, string>>(row.briefing, {}),
  metrics: parseJson<Record<string, string | number>>(row.metrics, {}),
  notes: row.notes ?? '',
  progress: Number(row.progress_percent),
  financeProgress: Number(row.finance_progress_percent),
  submittedAt: row.submitted_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

async function presentWithResponses(id: number) {
  const row = await db<SubmissionRow>('submissions as s')
    .leftJoin('services as sv', 'sv.id', 's.service_id')
    .select('s.*', 'sv.name as service_name')
    .where('s.id', id)
    .first();
  if (!row) throw notFound('Submission not found.');
  const responses = await db('submission_responses').where({ submission_id: id }).select('item_id', 'is_done', 'is_na', 'note');
  return {
    ...presentSubmission(row),
    responses: (responses as { item_id: string; is_done: 0 | 1; is_na: 0 | 1; note: string | null }[]).map((response) => ({
      itemId: response.item_id,
      isDone: Boolean(response.is_done),
      isNa: Boolean(response.is_na),
      note: response.note ?? '',
    })),
  };
}

checklistsRouter.get(
  '/template',
  asyncHandler(async (_req, res) => {
    const services = await loadStructure();
    const company = await getCompanySettings();
    const settingsRow = await db('app_settings').where({ setting_key: 'checklist' }).first<{ setting_value: unknown } | undefined>();
    const config = parseJson<{ briefing?: unknown[]; metrics?: unknown[]; currency?: string }>(settingsRow?.setting_value, {});
    res.json({
      data: {
        services,
        briefing: config.briefing ?? [],
        metrics: config.metrics ?? [],
        currency: config.currency ?? company.currency,
      },
    });
  }),
);

const listFiltersSchema = z.object({
  reportType: z.enum(['daily', 'weekly']).default('daily'),
  date: zDate.optional(),
  weekStart: zDate.optional(),
  week: zDate.optional(),
  serviceId: z.string().trim().min(1).max(30).optional(),
  status: z.enum(['draft', 'submitted']).optional(),
  from: zDate.optional(),
  to: zDate.optional(),
});

checklistsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req.query, 20);
    const filters = parseQuery(listFiltersSchema, req.query);
    if (!isManager(req.user!) && filters.serviceId && !serviceAccess(req.user!, filters.serviceId)) throw forbidden();
    if (!isManager(req.user!) && !req.user!.serviceIds.length) {
      res.json({ data: [], meta: buildMeta(page, pageSize, 0) });
      return;
    }

    const query = db<SubmissionRow>('submissions as s')
      .leftJoin('services as sv', 'sv.id', 's.service_id')
      .select('s.*', 'sv.name as service_name')
      .where('s.report_type', filters.reportType);
    if (!isManager(req.user!)) {
      query.where('s.prepared_by', req.user!.id).whereIn('s.service_id', req.user!.serviceIds);
    }
    if (filters.serviceId) query.where('s.service_id', filters.serviceId);
    const weekParam = filters.weekStart ?? filters.week;
    const periodColumn = filters.reportType === 'daily' ? 's.submission_date' : 's.week_start';
    if (filters.reportType === 'daily' && filters.date) query.where('s.submission_date', filters.date);
    if (weekParam) query.where('s.week_start', startOfWeek(weekParam));
    if (filters.status) query.where('s.status', filters.status);
    if (filters.from) query.where(periodColumn, '>=', filters.reportType === 'daily' ? filters.from : startOfWeek(filters.from));
    if (filters.to) query.where(periodColumn, '<=', filters.reportType === 'daily' ? filters.to : filters.to);

    const countRow = await query.clone().clearSelect().clearOrder().count<{ count: string }>('s.id as count').first();
    const rows = await query.clone()
      .orderBy([
        { column: filters.reportType === 'daily' ? 's.submission_date' : 's.week_start', order: 'desc' },
        { column: 'sv.display_order', order: 'asc' },
      ])
      .limit(pageSize)
      .offset(offset);
    res.json({ data: rows.map(presentSubmission), meta: buildMeta(page, pageSize, Number(countRow?.count ?? 0)) });
  }),
);

checklistsRouter.get(
  '/weekly-summary',
  requireManager,
  asyncHandler(async (req, res) => {
    const { week } = parseQuery(z.object({ week: zDate.optional() }), req.query);
    const weekStart = startOfWeek(week ?? currentWeekStart());
    const [summary] = await buildWeeklySummaries(weekStart, weekStart);
    if (!summary) throw notFound('Weekly checklist summary not found.');
    res.json({ data: summary });
  }),
);

checklistsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const submission = await presentWithResponses(id);
    if (!serviceAccess(req.user!, submission.serviceId)) throw forbidden();
    if (!isManager(req.user!) && submission.preparedBy !== req.user!.id) throw forbidden('You can only view your own submissions.');
    res.json({ data: submission });
  }),
);

const responseSchema = z.object({
  itemId: z.string().trim().min(1).max(100),
  isDone: z.boolean().default(false),
  isNa: z.boolean().default(false),
  note: z.string().max(1000).optional().default(''),
}).refine((response) => !response.isDone || !response.isNa, 'An item cannot be both complete and N/A.');

const memoRecord = z.record(z.string().max(60), z.union([z.string().max(4000), z.number()]));

const submissionBodySchema = z.object({
  serviceId: z.string().trim().min(1).max(30),
  reportType: z.enum(['daily', 'weekly']).optional(),
  date: zDate.optional(),
  weekStart: zDate,
  status: z.enum(['draft', 'submitted']).optional(),
  briefing: memoRecord.default({}),
  metrics: memoRecord.default({}),
  notes: z.string().max(4000).optional().default(''),
  responses: z.array(responseSchema).max(300).default([]),
});

async function upsertSubmission(
  body: z.infer<typeof submissionBodySchema> & { status: 'draft' | 'submitted' },
  user: AuthUser,
  request: Request,
  existingId: number | null,
) {
  if (!serviceAccess(user, body.serviceId)) throw forbidden('You are not assigned to this service team.');
  const reportType = body.reportType ?? (body.date ? 'daily' : 'weekly');
  if (reportType === 'weekly' && !isManager(user) && !existingId) throw forbidden('Weekly service reports are managed by administrators.');
  if (reportType === 'daily' && !existingId && user.role !== 'staff') throw forbidden('Daily checklists are submitted by staff accounts.');

  let date: string | null = null;
  let week: string;
  if (reportType === 'daily') {
    if (!body.date) throw badRequest('A checklist date is required.');
    if (body.date > isoDate(new Date())) throw badRequest('Daily checklists cannot be submitted for a future date.');
    if (startOfWeek(body.weekStart) !== startOfWeek(body.date)) throw badRequest('The checklist date must belong to the reporting week.');
    date = body.date;
    week = startOfWeek(date);
  } else {
    if (body.date) throw badRequest('Weekly service reports do not use a daily date.');
    week = startOfWeek(body.weekStart);
  }

  const items = await db('checklist_items as i')
    .join('checklist_sections as sec', 'sec.id', 'i.section_id')
    .where('sec.service_id', body.serviceId)
    .select('i.id', 'sec.is_finance');
  if (!items.length) throw badRequest('This service has no checklist items configured.');
  const itemMap = new Map((items as { id: string; is_finance: 0 | 1 }[]).map((item) => [item.id, Boolean(item.is_finance)]));

  const seen = new Set<string>();
  for (const response of body.responses) {
    if (!itemMap.has(response.itemId)) throw badRequest(`Checklist item ${response.itemId} does not belong to this service.`);
    if (seen.has(response.itemId)) throw badRequest(`Duplicate response for ${response.itemId}.`);
    seen.add(response.itemId);
  }

  const total = itemMap.size;
  const financeItems = [...itemMap.entries()].filter(([, isFinance]) => isFinance).map(([id]) => id);
  const completed = new Set(body.responses.filter((response) => response.isDone || response.isNa).map((response) => response.itemId));
  const doneCount = [...completed].filter((id) => itemMap.has(id)).length;
  const financeDone = financeItems.filter((id) => completed.has(id)).length;
  const progress = Math.round((doneCount / total) * 100);
  const financeProgress = financeItems.length ? Math.round((financeDone / financeItems.length) * 100) : 100;

  if (body.status === 'submitted') {
    const missingFinance = financeItems.filter((id) => !completed.has(id));
    if (missingFinance.length) {
      throw conflict(`Finance & Administration checks must be closed or marked N/A before submission (${missingFinance.length} outstanding).`);
    }
  }

  const entryKey = reportType === 'daily' ? `daily:${user.id}:${body.serviceId}:${date}` : `weekly:${body.serviceId}:${week}`;
  const existing = existingId
    ? await db<SubmissionRow>('submissions').where({ id: existingId }).first()
    : await db<SubmissionRow>('submissions').where({ entry_key: entryKey }).first();

  if (existing) {
    if (existing.status === 'submitted' && !isManager(user)) throw forbidden('Submitted checklists are locked. Ask an administrator to reopen it.');
    if (!isManager(user) && existing.prepared_by !== user.id) throw forbidden('You can only edit your own submissions.');
    if (existing.service_id !== body.serviceId) throw badRequest('The service for a submission cannot be changed.');
    if (existing.report_type !== reportType) throw badRequest('The report type for a submission cannot be changed.');
    if (existing.week_start !== week) throw badRequest('The week for a submission cannot be changed.');
    if (existing.submission_date !== date) throw badRequest('The date for a submission cannot be changed.');
  }

  const submitterId = existing?.prepared_by ?? user.id;
  const result = await db.transaction(async (trx) => {
    let submissionId = existing?.id;
    const values = {
      service_id: body.serviceId,
      report_type: reportType,
      week_start: week,
      submission_date: date,
      entry_key: existing?.entry_key ?? entryKey,
      status: body.status,
      briefing: JSON.stringify(body.briefing),
      metrics: JSON.stringify(body.metrics),
      notes: body.notes || null,
      progress_percent: progress,
      finance_progress_percent: financeProgress,
      submitted_at: body.status === 'submitted'
        ? existing?.status === 'submitted' ? existing.submitted_at : new Date()
        : null,
      updated_at: new Date(),
    };

    if (submissionId) {
      await trx('submissions').where({ id: submissionId }).update(values);
      await trx('submission_responses').where({ submission_id: submissionId }).del();
    } else {
      const [inserted] = await trx('submissions').insert({
        ...values,
        prepared_by: user.id,
        prepared_name: user.fullName,
        prepared_role: roleLabel[user.role],
        created_by: user.id,
      });
      submissionId = Number(inserted);
    }

    const rows = body.responses.map((response) => ({
      submission_id: submissionId,
      item_id: response.itemId,
      is_done: response.isDone,
      is_na: response.isNa,
      note: response.note || null,
    }));
    if (rows.length) await trx('submission_responses').insert(rows);
    if (reportType === 'daily' && body.status === 'submitted' && submitterId) {
      await notifyCompletedStaffWeek(submitterId, week, trx);
    }
    return submissionId!;
  });

  await recordAudit({
    action: body.status === 'submitted' ? 'checklist.submitted' : 'checklist.draft_saved',
    entityType: 'submission',
    entityId: result,
    actor: user,
    request,
    detail: { serviceId: body.serviceId, reportType, date, weekStart: week, progress, status: body.status },
  });

  return presentWithResponses(result);
}

checklistsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parseBody(submissionBodySchema, req.body);
    const submission = await upsertSubmission({ ...body, status: body.status ?? 'draft' }, req.user!, req, null);
    res.status(201).json({ data: submission });
  }),
);

checklistsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db<SubmissionRow>('submissions').where({ id }).first();
    if (!existing) throw notFound('Submission not found.');
    const body = parseBody(submissionBodySchema, {
      ...req.body,
      serviceId: existing.service_id,
      reportType: existing.report_type,
      date: existing.submission_date ?? undefined,
      weekStart: existing.week_start,
    });
    const submission = await upsertSubmission({ ...body, status: body.status ?? existing.status }, req.user!, req, id);
    res.json({ data: submission });
  }),
);

checklistsRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db<SubmissionRow>('submissions').where({ id }).first();
    if (!existing) throw notFound('Submission not found.');
    await db('submissions').where({ id }).del();
    await recordAudit({ action: 'checklist.deleted', entityType: 'submission', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);
