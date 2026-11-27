import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Knex } from 'knex';
import { env } from '../../config/env';
import { db } from '../../db/knex';
import { conflict, forbidden, unauthorized } from '../../lib/errors';
import type { AuthUser, Role, StaffCategory } from '../../types/auth';

interface UserRow {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  photo_data: string | null;
  password_hash: string;
  role: Role;
  staff_category: StaffCategory | null;
  status: 'active' | 'inactive';
  must_change_password: 0 | 1;
  token_version: number;
}

interface SessionMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const hashToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');

const signAccessToken = (user: UserRow): string =>
  jwt.sign({ role: user.role, ver: user.token_version }, env.auth.accessSecret, {
    subject: String(user.id),
    expiresIn: env.auth.accessTtl as SignOptions['expiresIn'],
    algorithm: 'HS256',
    issuer: '630motions',
    audience: '630motions-api',
  });

export async function loadAuthUser(userId: number, connection: Knex = db): Promise<AuthUser | null> {
  const user = await connection<UserRow>('users').where({ id: userId }).first();
  if (!user || user.status !== 'active') return null;
  const scopes = await connection('user_services').where({ user_id: userId }).pluck('service_id');
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    email: user.email,
    photoData: user.photo_data ?? null,
    role: user.role,
    staffCategory: user.role === 'staff' ? user.staff_category : null,
    serviceIds: scopes as string[],
    mustChangePassword: Boolean(user.must_change_password),
    tokenVersion: user.token_version,
  };
}

export function verifyAccessToken(token: string): { userId: number; tokenVersion: number; role: Role } {
  try {
    const payload = jwt.verify(token, env.auth.accessSecret, {
      algorithms: ['HS256'],
      issuer: '630motions',
      audience: '630motions-api',
    }) as jwt.JwtPayload;
    if (!payload.sub) throw new Error('missing subject');
    return {
      userId: Number(payload.sub),
      tokenVersion: Number(payload.ver ?? 0),
      role: payload.role as Role,
    };
  } catch {
    throw unauthorized('Your session is invalid or has expired.');
  }
}

async function createRefreshToken(userId: number, meta: SessionMeta, connection: Knex = db): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + env.auth.refreshTtlDays * 24 * 60 * 60 * 1000);
  await connection('refresh_tokens').insert({
    user_id: userId,
    token_hash: hashToken(token),
    expires_at: expiresAt,
    ip_address: meta.ip?.slice(0, 45) ?? null,
    user_agent: meta.userAgent?.slice(0, 255) ?? null,
  });
  return { token, expiresAt };
}

export async function issueSession(userId: number, meta: SessionMeta): Promise<SessionTokens> {
  const user = await db<UserRow>('users').where({ id: userId }).first();
  if (!user || user.status !== 'active') throw unauthorized('This account is not active.');
  const refresh = await createRefreshToken(user.id, meta);
  return {
    accessToken: signAccessToken(user),
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  };
}

export async function authenticate(identifier: string, password: string, meta: SessionMeta): Promise<{ tokens: SessionTokens; user: AuthUser }> {
  const login = identifier.trim().toLowerCase();
  const user = await db<UserRow>('users')
    .whereRaw('LOWER(username) = ? OR LOWER(email) = ?', [login, login])
    .first();

  const genericError = unauthorized('Incorrect username or password.');
  if (!user) {
    // Constant-ish work factor to reduce username enumeration signal.
    await bcrypt.compare(password, '$2a$10$CwTycUXWue0Thq9StjUM0uJ8bWQxD7oQmVxK2nB6uKc9tAXHk1jvS');
    throw genericError;
  }
  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) throw genericError;
  if (user.status !== 'active') throw forbidden('This account has been deactivated. Contact an administrator.');

  await db('users').where({ id: user.id }).update({ last_login_at: new Date() });
  const tokens = await issueSession(user.id, meta);
  const authUser = await loadAuthUser(user.id);
  if (!authUser) throw unauthorized();
  return { tokens, user: authUser };
}

export async function rotateRefreshToken(rawToken: string, meta: SessionMeta): Promise<{ tokens: SessionTokens; user: AuthUser }> {
  const tokenHash = hashToken(rawToken);
  const result = await db.transaction(async (trx) => {
    const stored = await trx('refresh_tokens')
      .where({ token_hash: tokenHash })
      .forUpdate()
      .first<{ id: number; user_id: number; expires_at: Date; revoked_at: Date | null } | undefined>();

    if (!stored) throw unauthorized('Session expired. Please sign in again.');

    if (stored.revoked_at) {
      // Token reuse: assume theft and invalidate every session for this user.
      await trx('refresh_tokens').where({ user_id: stored.user_id }).whereNull('revoked_at').update({ revoked_at: new Date() });
      return { reused: true as const };
    }

    if (new Date(stored.expires_at).getTime() <= Date.now()) {
      throw unauthorized('Session expired. Please sign in again.');
    }

    const user = await trx<UserRow>('users').where({ id: stored.user_id }).first();
    if (!user || user.status !== 'active') throw unauthorized('This account is not active.');

    const revokedAt = new Date();
    const revoked = await trx('refresh_tokens')
      .where({ id: stored.id, token_hash: tokenHash })
      .whereNull('revoked_at')
      .update({ revoked_at: revokedAt });
    if (revoked !== 1) {
      await trx('refresh_tokens').where({ user_id: stored.user_id }).whereNull('revoked_at').update({ revoked_at: revokedAt });
      return { reused: true as const };
    }

    const refresh = await createRefreshToken(user.id, meta, trx);
    const authUser = await loadAuthUser(user.id, trx);
    if (!authUser) throw unauthorized('This account is not active.');
    return {
      reused: false as const,
      tokens: {
        accessToken: signAccessToken(user),
        refreshToken: refresh.token,
        refreshExpiresAt: refresh.expiresAt,
      },
      user: authUser,
    };
  });

  if (result.reused) throw unauthorized('Session was already used. Please sign in again.');
  return { tokens: result.tokens, user: result.user };
}

export async function revokeRefreshToken(rawToken: string): Promise<void> {
  await db('refresh_tokens').where({ token_hash: hashToken(rawToken) }).whereNull('revoked_at').update({ revoked_at: new Date() });
}

export async function revokeAllSessions(userId: number, exceptToken?: string): Promise<void> {
  const query = db('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at');
  if (exceptToken) query.whereNot({ token_hash: hashToken(exceptToken) });
  await query.update({ revoked_at: new Date() });
  await db('users').where({ id: userId }).increment('token_version', 1);
}

export async function changeOwnPassword(userId: number, currentPassword: string, newPassword: string): Promise<void> {
  const user = await db<UserRow>('users').where({ id: userId }).first();
  if (!user) throw unauthorized();
  const valid = await bcrypt.compare(currentPassword, user.password_hash);
  if (!valid) throw unauthorized('Your current password is incorrect.');
  const same = await bcrypt.compare(newPassword, user.password_hash);
  if (same) throw conflict('Choose a password you have not used before.');

  await db.transaction(async (trx) => {
    await trx('users')
      .where({ id: userId })
      .update({
        password_hash: await bcrypt.hash(newPassword, 12),
        must_change_password: false,
        password_changed_at: new Date(),
        token_version: user.token_version + 1,
      });
    await trx('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at').update({ revoked_at: new Date() });
  });

  await db('users').where({ id: userId }).update({ last_login_at: new Date() });
}

export { hashToken };
