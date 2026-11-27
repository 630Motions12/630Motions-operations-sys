import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { forbidden, notFound } from '../../lib/errors';
import { parseBody, zOptionalDate, zOptionalText } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { isManager } from '../../types/auth';
import { createNotification, notifyManagers } from '../notifications/notifications.service';
import { assertReferenced, findOrThrow, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const priority = z.enum(['Low', 'Medium', 'High', 'Critical']);
const status = z.enum(['Pending', 'In Progress', 'Completed', 'Blocked']);

const createSchema = z.object({
  title: z.string().trim().min(2).max(190),
  description: zOptionalText(4000),
  assigneeUserId: zOptionalId,
  serviceId: zOptionalText(30),
  projectId: zOptionalId,
  priority: priority.default('Medium'),
  status: status.default('Pending'),
  dueDate: zOptionalDate,
});

const updateSchema = createSchema.partial();
const staffUpdateSchema = z.object({ status });

const taskSelection = () =>
  db('tasks as t')
    .leftJoin('users as u', 'u.id', 't.assignee_user_id')
    .leftJoin('projects as p', 'p.id', 't.project_id')
    .leftJoin('services as sv', 'sv.id', 't.service_id')
    .select('t.*', 'u.full_name as assignee_name', 'p.name as project_name', 'sv.name as service_name');

tasksRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = taskSelection();
    if (!isManager(req.user!)) builder.where('t.assignee_user_id', req.user!.id);
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['t.title', 't.description', 'u.full_name'],
      filters: {
        status: 't.status',
        priority: 't.priority',
        assigneeUserId: 't.assignee_user_id',
        projectId: 't.project_id',
        serviceId: 't.service_id',
      },
      dateRange: { column: 't.due_date' },
      sortable: ['due_date', 'created_at', 'title', 'status'],
      defaultSort: [{ column: 't.created_at', order: 'desc' }],
      countColumn: 't.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

tasksRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await taskSelection().where('t.id', Number(req.params.id)).first();
    if (!row) throw notFound('Task not found.');
    if (!isManager(req.user!) && Number(row.assignee_user_id) !== req.user!.id) throw forbidden('This task is not assigned to you.');
    res.json({ data: toDto(row) });
  }),
);

tasksRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    await assertReferenced('users', body.assigneeUserId, 'Assignee');
    await assertReferenced('services', body.serviceId, 'Service line');
    await assertReferenced('projects', body.projectId, 'Project');
    const [id] = await db.transaction(async (trx) => {
      const result = await trx('tasks').insert({
        ...toDb(body),
        completed_at: body.status === 'Completed' ? new Date() : null,
        created_by: req.user!.id,
      });
      if (body.assigneeUserId && body.assigneeUserId !== req.user!.id) {
        await createNotification(
          {
            userId: body.assigneeUserId,
            type: 'task_assigned',
            title: 'New task assigned',
            message: body.title,
            entityType: 'task',
            entityId: Number(result[0]),
          },
          trx,
        );
      }
      return result;
    });
    const row = await taskSelection().where('t.id', Number(id)).first();
    await recordAudit({ action: 'task.created', entityType: 'task', entityId: Number(id), actor: req.user!, request: req, detail: { title: body.title } });
    res.status(201).json({ data: toDto(row!) });
  }),
);

tasksRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('tasks', id, 'Task');
    const staff = !isManager(req.user!);
    if (staff && Number(existing.assignee_user_id) !== req.user!.id) throw forbidden('You can only update tasks assigned to you.');

    const body = staff ? parseBody(staffUpdateSchema, req.body) : parseBody(updateSchema, req.body);
    if (!staff) {
      await assertReferenced('users', (body as { assigneeUserId?: number }).assigneeUserId, 'Assignee');
      await assertReferenced('services', (body as { serviceId?: string }).serviceId, 'Service line');
      await assertReferenced('projects', (body as { projectId?: number }).projectId, 'Project');
    }
    const updates: Record<string, unknown> = { ...toDb(body as Record<string, unknown>), updated_at: new Date() };
    if ((body as { status?: string }).status) updates.completed_at = (body as { status?: string }).status === 'Completed' ? new Date() : null;
    await db.transaction(async (trx) => {
      await trx('tasks').where({ id }).update(updates);
      const changedStatus = Boolean((body as { status?: string }).status);
      const nextAssignee = (body as { assigneeUserId?: number }).assigneeUserId;
      if (nextAssignee && nextAssignee !== req.user!.id && nextAssignee !== Number(existing.assignee_user_id)) {
        await createNotification(
          {
            userId: nextAssignee,
            type: 'task_assigned',
            title: 'Task assigned to you',
            message: String(existing.title),
            entityType: 'task',
            entityId: id,
          },
          trx,
        );
      } else if (staff && changedStatus) {
        await notifyManagers(
          {
            type: 'task_updated',
            title: 'Task status updated',
            message: `${req.user!.fullName} updated “${String(existing.title)}”.`,
            entityType: 'task',
            entityId: id,
          },
          req.user!.id,
          trx,
        );
      } else if (changedStatus && Number(existing.assignee_user_id) && Number(existing.assignee_user_id) !== req.user!.id) {
        await createNotification(
          {
            userId: Number(existing.assignee_user_id),
            type: 'task_updated',
            title: 'Task updated',
            message: String(existing.title),
            entityType: 'task',
            entityId: id,
          },
          trx,
        );
      }
    });
    const row = await taskSelection().where('t.id', id).first();
    await recordAudit({ action: 'task.updated', entityType: 'task', entityId: id, actor: req.user!, request: req, detail: body });
    res.json({ data: toDto(row!) });
  }),
);

tasksRouter.get(
  '/:id/comments',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const task = await findOrThrow<{ assignee_user_id: number | null }>('tasks', id, 'Task');
    if (!isManager(req.user!) && Number(task.assignee_user_id) !== req.user!.id) throw forbidden('This task is not assigned to you.');
    const comments = await db('task_comments as tc')
      .join('users as u', 'u.id', 'tc.author_id')
      .where('tc.task_id', id)
      .orderBy('tc.created_at', 'asc')
      .select('tc.*', 'u.full_name as author_name');
    res.json({ data: rowsToDto(comments) });
  }),
);

tasksRouter.post(
  '/:id/comments',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const task = await findOrThrow<{ assignee_user_id: number | null; title: string }>('tasks', id, 'Task');
    if (!isManager(req.user!) && Number(task.assignee_user_id) !== req.user!.id) throw forbidden('This task is not assigned to you.');
    const body = parseBody(z.object({ message: z.string().trim().min(2).max(4000) }), req.body);
    const [inserted] = await db.transaction(async (trx) => {
      const result = await trx('task_comments').insert({ task_id: id, author_id: req.user!.id, message: body.message });
      if (!isManager(req.user!)) {
        await notifyManagers(
          {
            type: 'task_comment',
            title: 'New task comment',
            message: `${req.user!.fullName} commented on “${task.title}”.`,
            entityType: 'task',
            entityId: id,
          },
          req.user!.id,
          trx,
        );
      } else if (Number(task.assignee_user_id) && Number(task.assignee_user_id) !== req.user!.id) {
        await createNotification(
          {
            userId: Number(task.assignee_user_id),
            type: 'task_comment',
            title: 'New task comment',
            message: task.title,
            entityType: 'task',
            entityId: id,
          },
          trx,
        );
      }
      return result;
    });
    const row = await db('task_comments as tc')
      .join('users as u', 'u.id', 'tc.author_id')
      .where('tc.id', Number(inserted))
      .select('tc.*', 'u.full_name as author_name')
      .first();
    res.status(201).json({ data: toDto(row!) });
  }),
);

tasksRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const task = await findOrThrow<{ title: string }>('tasks', id, 'Task');
    await db('tasks').where({ id }).del();
    await recordAudit({ action: 'task.deleted', entityType: 'task', entityId: id, actor: req.user!, request: req, detail: { title: task.title } });
    res.status(204).end();
  }),
);
