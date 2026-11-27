import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { round2 } from '../../lib/http';
import { parseBody, zDate, zMoney, zOptionalDate, zOptionalText } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { isManager } from '../../types/auth';
import { findAccessibleProject } from '../collaboration/project-access';
import { generatePublicToken, hashPublicToken } from '../collaboration/public-token';
import { notifyManagers } from '../notifications/notifications.service';
import { assertReferenced, findOrThrow, nextCode, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const baseSchema = {
  name: z.string().trim().min(2).max(190),
  clientId: zOptionalId,
  serviceId: zOptionalText(30),
  ownerUserId: zOptionalId,
  budget: zMoney.default(0),
  startDate: zOptionalDate,
  dueDate: zOptionalDate,
  status: z.enum(['Planning', 'In Progress', 'On Hold', 'Completed', 'Cancelled']).default('Planning'),
  description: zOptionalText(4000),
  projectCode: zOptionalText(30),
};

const createSchema = z.object(baseSchema);
const updateSchema = z.object({
  name: baseSchema.name.optional(),
  clientId: baseSchema.clientId,
  serviceId: baseSchema.serviceId,
  ownerUserId: baseSchema.ownerUserId,
  budget: baseSchema.budget.optional(),
  startDate: baseSchema.startDate,
  dueDate: baseSchema.dueDate,
  status: baseSchema.status.optional(),
  description: baseSchema.description,
  projectCode: baseSchema.projectCode,
});

function validateDates(startDate?: string | null, dueDate?: string | null): void {
  if (startDate && dueDate && dueDate < startDate) throw badRequest('The due date cannot be before the start date.');
}

const projectSelection = () =>
  db('projects as p')
    .leftJoin('clients as c', 'c.id', 'p.client_id')
    .leftJoin('services as sv', 'sv.id', 'p.service_id')
    .leftJoin('users as u', 'u.id', 'p.owner_user_id')
    .select('p.*', 'c.name as client_name', 'sv.name as service_name', 'u.full_name as owner_name')
    .select(
      db.raw(
        `(SELECT COALESCE(SUM(ft.amount), 0) FROM finance_transactions ft
          WHERE ft.project_id = p.id AND ft.txn_type = 'Income' AND ft.approval_status = 'Approved' AND ft.status <> 'Void') AS actual_income`,
      ),
      db.raw(
        `(SELECT COALESCE(SUM(ft.amount), 0) FROM finance_transactions ft
          WHERE ft.project_id = p.id AND ft.txn_type = 'Expense' AND ft.approval_status = 'Approved' AND ft.status <> 'Void') AS actual_expenses`,
      ),
      db.raw(
        `(SELECT COALESCE(SUM(inv.amount), 0) FROM invoices inv
          WHERE inv.project_id = p.id AND inv.status <> 'Void') AS invoiced_amount`,
      ),
    );

const enrichProject = (row: Record<string, unknown>) => {
  const income = Number(row.actual_income ?? 0);
  const expenses = Number(row.actual_expenses ?? 0);
  const budget = Number(row.budget ?? 0);
  const project = toDto(row);
  delete project.publicTokenHash;
  project.publicLinkEnabled = Boolean(project.publicLinkEnabled);
  return {
    ...project,
    recordedMargin: round2(income - expenses),
    budgetVariance: round2(budget - expenses),
    budgetUtilization: budget > 0 ? Math.round((expenses / budget) * 1000) / 10 : null,
  };
};

projectsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = projectSelection();
    if (!isManager(req.user!)) {
      if (!req.user!.serviceIds.length) builder.whereRaw('1 = 0');
      else builder.whereIn('p.service_id', req.user!.serviceIds);
    }
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['p.name', 'c.name', 'p.project_code'],
      filters: { status: 'p.status', clientId: 'p.client_id', serviceId: 'p.service_id' },
      sortable: ['name', 'due_date', 'created_at', 'budget'],
      defaultSort: [{ column: 'p.created_at', order: 'desc' }],
      countColumn: 'p.id',
    });
    res.json({ data: rows.map(enrichProject), meta });
  }),
);

projectsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findAccessibleProject(id, req.user!);
    const row = await projectSelection().where('p.id', id).first();
    if (!row) throw notFound('Project not found.');
    res.json({ data: enrichProject(row) });
  }),
);

projectsRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    validateDates(body.startDate, body.dueDate);
    await assertReferenced('clients', body.clientId, 'Client');
    await assertReferenced('services', body.serviceId, 'Service line');
    await assertReferenced('users', body.ownerUserId, 'Project owner');
    const projectCode = body.projectCode || (await nextCode('PRJ', 'projects', 'project_code', true));
    const [id] = await db('projects').insert({ ...toDb(body), project_code: projectCode, created_by: req.user!.id });
    const row = await projectSelection().where('p.id', Number(id)).first();
    await recordAudit({ action: 'project.created', entityType: 'project', entityId: Number(id), actor: req.user!, request: req, detail: { name: body.name } });
    res.status(201).json({ data: enrichProject(row!) });
  }),
);

projectsRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('projects', id, 'Project');
    const body = parseBody(updateSchema, req.body);
    validateDates(
      (body.startDate ?? (existing.start_date as string | null)) || null,
      (body.dueDate ?? (existing.due_date as string | null)) || null,
    );
    await assertReferenced('clients', body.clientId, 'Client');
    await assertReferenced('services', body.serviceId, 'Service line');
    await assertReferenced('users', body.ownerUserId, 'Project owner');
    if (Object.keys(body).length) await db('projects').where({ id }).update({ ...toDb(body), updated_at: new Date() });
    const row = await projectSelection().where('p.id', id).first();
    await recordAudit({ action: 'project.updated', entityType: 'project', entityId: id, actor: req.user!, request: req });
    res.json({ data: enrichProject(row!) });
  }),
);

projectsRouter.get(
  '/:id/client-link',
  requireManager,
  asyncHandler(async (req, res) => {
    const project = await findOrThrow<Record<string, unknown>>('projects', Number(req.params.id), 'Project');
    res.json({
      data: {
        enabled: Boolean(project.public_link_enabled),
        createdAt: project.public_link_created_at ?? null,
        rotatedAt: project.public_link_rotated_at ?? null,
      },
    });
  }),
);

projectsRouter.post(
  '/:id/client-link',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('projects', id, 'Project');
    const token = generatePublicToken();
    const now = new Date();
    await db('projects').where({ id }).update({
      public_link_enabled: true,
      public_token_hash: hashPublicToken(token),
      public_link_created_at: now,
      public_link_rotated_at: now,
    });
    await recordAudit({ action: 'project.client_link_rotated', entityType: 'project', entityId: id, actor: req.user!, request: req });
    res.status(201).json({ data: { enabled: true, token, path: `/feedback/${token}`, createdAt: now, rotatedAt: now } });
  }),
);

projectsRouter.delete(
  '/:id/client-link',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('projects', id, 'Project');
    await db('projects').where({ id }).update({
      public_link_enabled: false,
      public_token_hash: null,
      public_link_created_at: null,
      public_link_rotated_at: null,
    });
    await recordAudit({ action: 'project.client_link_revoked', entityType: 'project', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);

projectsRouter.get(
  '/:id/updates',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findAccessibleProject(id, req.user!);
    const updates = await db('project_updates as pu')
      .join('users as u', 'u.id', 'pu.author_id')
      .where('pu.project_id', id)
      .orderBy('pu.created_at', 'desc')
      .limit(100)
      .select('pu.*', 'u.full_name as author_name');
    res.json({ data: rowsToDto(updates) });
  }),
);

projectsRouter.post(
  '/:id/updates',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findAccessibleProject(id, req.user!);
    const body = parseBody(
      z.object({ title: z.string().trim().min(3).max(160), message: z.string().trim().min(5).max(5000) }),
      req.body,
    );
    const [inserted] = await db.transaction(async (trx) => {
      const result = await trx('project_updates').insert({ project_id: id, author_id: req.user!.id, ...body });
      if (!isManager(req.user!)) {
        await notifyManagers(
          {
            type: 'project_update',
            title: 'New client update',
            message: `${req.user!.fullName} shared an update for a project.`,
            entityType: 'project',
            entityId: id,
          },
          req.user!.id,
          trx,
        );
      }
      return result;
    });
    const row = await db('project_updates as pu')
      .join('users as u', 'u.id', 'pu.author_id')
      .where('pu.id', Number(inserted))
      .select('pu.*', 'u.full_name as author_name')
      .first();
    await recordAudit({
      action: 'project.update_created',
      entityType: 'project',
      entityId: id,
      actor: req.user!,
      request: req,
      detail: { updateId: Number(inserted), title: body.title },
    });
    res.status(201).json({ data: toDto(row!) });
  }),
);

projectsRouter.delete(
  '/:id/updates/:updateId',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const updateId = Number(req.params.updateId);
    await findAccessibleProject(id, req.user!);
    const update = await db('project_updates').where({ id: updateId, project_id: id }).first();
    if (!update) throw notFound('Project update not found.');
    if (!isManager(req.user!) && Number(update.author_id) !== req.user!.id) throw forbidden('You can only delete your own updates.');
    await db('project_updates').where({ id: updateId }).del();
    await recordAudit({ action: 'project.update_deleted', entityType: 'project', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);

projectsRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const project = await findOrThrow<{ name: string }>('projects', id, 'Project');
    const [finance] = await db('finance_transactions').where({ project_id: id }).count<[{ count: string }]>('id as count');
    const [invoices] = await db('invoices').where({ project_id: id }).count<[{ count: string }]>('id as count');
    const [tasks] = await db('tasks').where({ project_id: id }).count<[{ count: string }]>('id as count');
    if (Number(finance.count) + Number(invoices.count) + Number(tasks.count) > 0) {
      throw conflict('This project has linked transactions, invoices or tasks. Archive it by setting the status to Cancelled instead.');
    }
    await db('projects').where({ id }).del();
    await recordAudit({ action: 'project.deleted', entityType: 'project', entityId: id, actor: req.user!, request: req, detail: { name: project.name } });
    res.status(204).end();
  }),
);
