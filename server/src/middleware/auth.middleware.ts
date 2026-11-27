import type { NextFunction, Request, Response } from 'express';
import { forbidden, unauthorized } from '../lib/errors';
import { asyncHandler } from '../lib/async-handler';
import { loadAuthUser, verifyAccessToken } from '../modules/auth/auth.service';
import type { Role } from '../types/auth';

const PASSWORD_CHANGE_ALLOWED = ['/api/auth/me', '/api/auth/change-password', '/api/auth/logout', '/api/auth/logout-all'];

export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) throw unauthorized('Sign in to continue.');
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  const user = await loadAuthUser(payload.userId);
  if (!user) throw unauthorized('Your session is no longer valid.');
  if (user.tokenVersion !== payload.tokenVersion) throw unauthorized('Your session was ended. Please sign in again.');
  if (user.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.some((route) => req.originalUrl.split('?')[0]?.startsWith(route))) {
    throw forbidden('Change your temporary password before continuing.');
  }
  req.user = user;
  next();
});

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden('You do not have access to this area.'));
    next();
  };

export const requireAdmin = requireRole('admin');
export const requireManager = requireRole('admin', 'manager');

export const blockUntilPasswordChanged = (req: Request, _res: Response, next: NextFunction): void => {
  if (req.user?.mustChangePassword) {
    return next(forbidden('Change your temporary password before continuing.'));
  }
  next();
};
