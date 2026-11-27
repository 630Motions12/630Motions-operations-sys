import { Router } from 'express';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { requireAuth } from '../../middleware/auth.middleware';
import { rowsToDto } from '../resources/helpers';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const notifications = await db('notifications')
      .where({ user_id: req.user!.id })
      .orderBy('created_at', 'desc')
      .limit(100);
    const [unread] = await db('notifications')
      .where({ user_id: req.user!.id })
      .whereNull('read_at')
      .count<{ count: string }>({ count: '*' });
    res.json({ data: rowsToDto(notifications), unreadCount: Number(unread?.count ?? 0) });
  }),
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await db('notifications').where({ user_id: req.user!.id }).whereNull('read_at').update({ read_at: new Date() });
    res.status(204).end();
  }),
);

notificationsRouter.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    await db('notifications').where({ id: Number(req.params.id), user_id: req.user!.id }).whereNull('read_at').update({ read_at: new Date() });
    res.status(204).end();
  }),
);
