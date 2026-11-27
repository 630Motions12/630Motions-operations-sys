import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { notFound } from '../../lib/errors';
import { parseBody } from '../../lib/validation';
import { hashPublicToken, isValidPublicToken } from '../collaboration/public-token';
import { notifyManagers } from '../notifications/notifications.service';
import { toDto } from '../resources/helpers';

export const publicRouter = Router();

const feedbackSchema = z.object({
  submitterName: z.string().trim().min(2, 'Enter your name.').max(150),
  submitterEmail: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.string().trim().email('Enter a valid email address.').max(190).optional(),
  ),
  category: z.enum(['General', 'Delivery', 'Quality', 'Communication', 'Other']).default('General'),
  rating: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.coerce.number().int().min(1).max(5).optional(),
  ),
  message: z.string().trim().min(5, 'Tell us a little more.').max(5000),
});

async function resolveProject(token: string) {
  if (!isValidPublicToken(token)) throw notFound('This feedback link is invalid or has been closed.');
  const project = await db('projects')
    .where({ public_token_hash: hashPublicToken(token), public_link_enabled: true })
    .first('id', 'name', 'description', 'status', 'created_at');
  if (!project) throw notFound('This feedback link is invalid or has been closed.');
  return project;
}

publicRouter.get(
  '/projects/:token',
  asyncHandler(async (req, res) => {
    const project = await resolveProject(String(req.params.token));
    res.json({ data: { project: toDto(project) } });
  }),
);

publicRouter.get(
  '/projects/:token/updates',
  asyncHandler(async (req, res) => {
    const project = await resolveProject(String(req.params.token));
    const updates = await db('project_updates as pu')
      .join('users as u', 'u.id', 'pu.author_id')
      .where('pu.project_id', project.id)
      .orderBy('pu.created_at', 'desc')
      .limit(50)
      .select('pu.id', 'pu.project_id', 'pu.title', 'pu.message', 'pu.created_at', 'u.full_name as author_name');
    res.json({ data: { updates: updates.map((row) => toDto(row)) } });
  }),
);

publicRouter.post(
  '/projects/:token/feedback',
  asyncHandler(async (req, res) => {
    const project = await resolveProject(String(req.params.token));
    const body = parseBody(feedbackSchema, req.body);
    const [id] = await db.transaction(async (trx) => {
      const inserted = await trx('feedback').insert({
        project_id: project.id,
        submitter_name: body.submitterName,
        submitter_email: body.submitterEmail ?? null,
        category: body.category,
        rating: body.rating ?? null,
        message: body.message,
      });
      await notifyManagers(
        {
          type: 'feedback_received',
          title: 'New client feedback',
          message: `${body.submitterName} sent feedback for ${project.name}`,
          entityType: 'feedback',
          entityId: Number(inserted[0]),
        },
        undefined,
        trx,
      );
      return inserted;
    });
    res.status(201).json({ data: { id: Number(id), message: 'Thank you. Your feedback has been sent to the team.' } });
  }),
);
