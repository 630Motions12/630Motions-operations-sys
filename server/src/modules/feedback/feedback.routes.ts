import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { conflict, notFound } from '../../lib/errors';
import { parseBody } from '../../lib/validation';
import { requireAuth, requireManager } from '../../middleware/auth.middleware';
import { createNotification } from '../notifications/notifications.service';
import { findOrThrow, paginateQuery, rowsToDto, toDto } from '../resources/helpers';

export const feedbackRouter = Router();
feedbackRouter.use(requireAuth, requireManager);

const selection = () =>
  db('feedback as f')
    .join('projects as p', 'p.id', 'f.project_id')
    .leftJoin('users as a', 'a.id', 'f.assigned_to_user_id')
    .leftJoin('users as r', 'r.id', 'f.resolved_by')
    .select('f.*', 'p.name as project_name', 'a.full_name as assigned_name', 'r.full_name as resolved_by_name');

const statusSchema = z.enum(['new', 'in_review', 'resolved']);
const optionalAssignee = z.preprocess(
  (value) => (value === '' ? null : value),
  z.union([z.coerce.number().int().positive(), z.null()]).optional(),
);

feedbackRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows, meta } = await paginateQuery(selection(), req, {
      searchColumns: ['f.submitter_name', 'f.submitter_email', 'f.message', 'p.name'],
      filters: { status: 'f.status', projectId: 'f.project_id', assigneeUserId: 'f.assigned_to_user_id' },
      sortable: ['created_at', 'status'],
      defaultSort: [{ column: 'f.created_at', order: 'desc' }],
      countColumn: 'f.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

feedbackRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await selection().where('f.id', Number(req.params.id)).first();
    if (!row) throw notFound('Feedback not found.');
    const replies = await db('feedback_replies as fr')
      .join('users as u', 'u.id', 'fr.author_id')
      .where('fr.feedback_id', row.id)
      .orderBy('fr.created_at', 'asc')
      .select('fr.*', 'u.full_name as author_name');
    res.json({ data: { feedback: toDto(row), replies: rowsToDto(replies) } });
  }),
);

feedbackRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('feedback', id, 'Feedback');
    const body = parseBody(z.object({ status: statusSchema.optional(), assignedToUserId: optionalAssignee }), req.body);
    if (!Object.keys(body).length) throw conflict('No changes were supplied.');
    if (body.assignedToUserId) {
      const assignee = await db('users').where({ id: body.assignedToUserId }).first('id', 'role');
      if (!assignee || !['admin', 'manager'].includes(assignee.role)) {
        throw conflict('Assignee must be an administrator or manager.');
      }
    }
    const updates: Record<string, unknown> = { updated_at: new Date() };
    if (body.status) updates.status = body.status;
    if (body.assignedToUserId !== undefined) {
      updates.assigned_to_user_id = body.assignedToUserId;
      if (!body.status) updates.status = 'in_review';
    }
    if (updates.status === 'resolved') {
      updates.resolved_at = new Date();
      updates.resolved_by = req.user!.id;
    } else if (existing.status === 'resolved') {
      updates.resolved_at = null;
      updates.resolved_by = null;
    }

    const updated = await db.transaction(async (trx) => {
      await trx('feedback').where({ id }).update(updates);
      if (body.assignedToUserId && body.assignedToUserId !== req.user!.id) {
        await createNotification(
          {
            userId: body.assignedToUserId,
            type: 'feedback_updated',
            title: 'Feedback assigned to you',
            message: 'A manager assigned client feedback for your review.',
            entityType: 'feedback',
            entityId: id,
          },
          trx,
        );
      }
      return trx('feedback').where({ id }).first();
    });
    res.json({ data: toDto(updated as Record<string, unknown>) });
  }),
);

feedbackRouter.post(
  '/:id/replies',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('feedback', id, 'Feedback');
    const body = parseBody(z.object({ message: z.string().trim().min(2).max(5000) }), req.body);
    const [inserted] = await db('feedback_replies').insert({ feedback_id: id, author_id: req.user!.id, message: body.message });
    const row = await db('feedback_replies as fr')
      .join('users as u', 'u.id', 'fr.author_id')
      .where('fr.id', Number(inserted))
      .select('fr.*', 'u.full_name as author_name')
      .first();
    res.status(201).json({ data: toDto(row!) });
  }),
);
