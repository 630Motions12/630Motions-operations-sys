import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { safeAudit } from '../../lib/audit';
import { conflict, unauthorized } from '../../lib/errors';
import { parseBody } from '../../lib/validation';
import { requireAuth } from '../../middleware/auth.middleware';
import type { AuthUser } from '../../types/auth';
import { clearRefreshCookie, setRefreshCookie } from './auth.cookies';
import { authenticate, changeOwnPassword, issueSession, loadAuthUser, revokeRefreshToken, rotateRefreshToken } from './auth.service';

const knownServices = async (serviceIds: string[]): Promise<string[]> => {
  if (!serviceIds.length) return [];
  const rows = await db('services').whereIn('id', serviceIds).pluck('id');
  return rows as string[];
};

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your username or email.').max(190),
  password: z.string().min(1, 'Enter your password.').max(200),
});

const MAX_PHOTO_CHARS = 1_800_000;
const PHOTO_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const photoDataSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  z
    .string()
    .max(MAX_PHOTO_CHARS, 'The photo is too large. Choose an image smaller than 1.3 MB.')
    .refine((value) => PHOTO_PATTERN.test(value), 'Upload a JPEG, PNG or WebP image.')
    .nullable()
    .optional(),
);

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z
    .string()
    .min(10, 'Use at least 10 characters.')
    .max(200)
    .regex(/[A-Za-z]/, 'Include at least one letter.')
    .regex(/[0-9]/, 'Include at least one number.'),
});

export const toAuthDto = (user: AuthUser) => ({
  id: user.id,
  username: user.username,
  fullName: user.fullName,
  email: user.email,
  photoData: user.photoData,
  role: user.role,
  serviceIds: user.serviceIds,
  mustChangePassword: user.mustChangePassword,
});

export const authRouter = Router();

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = parseBody(loginSchema, req.body);
    const { tokens, user } = await authenticate(body.identifier, body.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    setRefreshCookie(res, tokens.refreshToken, tokens.refreshExpiresAt);
    const services = await knownServices(user.serviceIds);
    safeAudit({ action: 'auth.login', entityType: 'user', entityId: user.id, actor: user, request: req });
    res.json({
      data: {
        user: { ...toAuthDto({ ...user, serviceIds: services }) },
        accessToken: tokens.accessToken,
      },
    });
  }),
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[env.auth.refreshCookieName];
    if (!token) throw unauthorized('No active session.');
    const { tokens, user } = await rotateRefreshToken(token, { ip: req.ip, userAgent: req.headers['user-agent'] });
    setRefreshCookie(res, tokens.refreshToken, tokens.refreshExpiresAt);
    res.json({ data: { user: toAuthDto({ ...user, serviceIds: await knownServices(user.serviceIds) }), accessToken: tokens.accessToken } });
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[env.auth.refreshCookieName];
    if (token) await revokeRefreshToken(token);
    clearRefreshCookie(res);
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    res.json({
      data: {
        user: toAuthDto({ ...user, serviceIds: await knownServices(user.serviceIds) }),
      },
    });
  }),
);

authRouter.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parseBody(changePasswordSchema, req.body);
    const user = req.user!;
    await changeOwnPassword(user.id, body.currentPassword, body.newPassword);
    const tokens = await issueSession(user.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    setRefreshCookie(res, tokens.refreshToken, tokens.refreshExpiresAt);
    const updated = await loadAuthUser(user.id);
    if (!updated) throw unauthorized();
    safeAudit({ action: 'auth.password_changed', entityType: 'user', entityId: user.id, actor: updated, request: req });
    res.json({ data: { user: toAuthDto({ ...updated, serviceIds: await knownServices(updated.serviceIds) }), accessToken: tokens.accessToken } });
  }),
);

authRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      email: z
        .preprocess((value) => (value === '' ? null : value), z.string().trim().email('Enter a valid email address.').max(190).nullable())
        .optional(),
      photoData: photoDataSchema,
    });
    const body = parseBody(schema, req.body);
    const user = req.user!;
    if (body.email) {
      const clash = await db('users').whereRaw('LOWER(email) = ?', [body.email.toLowerCase()]).whereNot({ id: user.id }).first();
      if (clash) throw conflict('That email is already used by another account.');
    }
    if (body.email !== undefined) await db('users').where({ id: user.id }).update({ email: body.email });
    if (body.photoData !== undefined) {
      const photoSize = body.photoData ? body.photoData.length : null;
      await db('users').where({ id: user.id }).update({ photo_data: body.photoData, photo_size: photoSize });
      await db('employees').where({ user_id: user.id }).update({ photo_data: body.photoData, photo_size: photoSize });
    }
    const updated = await loadAuthUser(user.id);
    if (!updated) throw unauthorized();
    safeAudit({ action: 'auth.profile_updated', entityType: 'user', entityId: user.id, actor: updated, request: req });
    res.json({ data: { user: toAuthDto({ ...updated, serviceIds: await knownServices(updated.serviceIds) }) } });
  }),
);

authRouter.post(
  '/logout-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { revokeAllSessions } = await import('./auth.service');
    await revokeAllSessions(req.user!.id);
    clearRefreshCookie(res);
    safeAudit({ action: 'auth.logout_all', entityType: 'user', entityId: req.user!.id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);
