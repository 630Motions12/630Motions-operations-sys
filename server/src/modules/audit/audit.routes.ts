import { Router } from 'express';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { requireAdmin, requireAuth } from '../../middleware/auth.middleware';
import { paginateQuery, rowsToDto } from '../resources/helpers';

export const auditRouter = Router();
auditRouter.use(requireAuth, requireAdmin);

auditRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = db('audit_events as a')
      .leftJoin('users as u', 'u.id', 'a.actor_user_id')
      .select('a.*', 'u.username as actor_username_current');
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['a.action', 'a.actor_username', 'a.entity_type', 'a.entity_id', 'a.detail'],
      filters: { action: 'a.action', entityType: 'a.entity_type', actor: 'a.actor_username', requestId: 'a.request_id' },
      dateRange: { column: 'a.occurred_at' },
      sortable: ['occurred_at', 'action', 'actor_username'],
      defaultSort: [{ column: 'a.occurred_at', order: 'desc' }],
      countColumn: 'a.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

auditRouter.get(
  '/actions',
  asyncHandler(async (_req, res) => {
    const actions = await db('audit_events').distinct('action').orderBy('action');
    res.json({ data: actions.map((row) => row.action) });
  }),
);
