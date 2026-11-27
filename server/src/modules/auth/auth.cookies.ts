import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env';

export const refreshCookieOptions = (expiresAt?: Date): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.auth.cookieSecure,
  path: '/api/auth',
  ...(expiresAt ? { expires: expiresAt } : {}),
});

export function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(env.auth.refreshCookieName, token, refreshCookieOptions(expiresAt));
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(env.auth.refreshCookieName, refreshCookieOptions());
}
