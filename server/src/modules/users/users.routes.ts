import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import type { Knex } from 'knex';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { buildMeta, parsePagination } from '../../lib/http';
import { parseBody } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import type { AuthUser, Role, StaffCategory } from '../../types/auth';

interface UserRecord {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  photo_data: string | null;
  role: Role;
  staff_category: StaffCategory | null;
  status: 'active' | 'inactive';
  must_change_password: 0 | 1;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export const usersRouter = Router();
usersRouter.use(requireAuth);

const roleEnum = z.enum(['admin', 'manager', 'staff']);
const statusEnum = z.enum(['active', 'inactive']);
const staffCategoryEnum = z.enum(['partnership', 'business_development']);
const staffCategorySchema = z.preprocess(
  (value) => (value === '' ? null : value),
  z.union([staffCategoryEnum, z.null()]).optional(),
);
const serviceIdsSchema = z.array(z.string().trim().min(1).max(30)).max(20).default([]);

async function present(rows: UserRecord[]) {
  const ids = rows.map((row) => row.id);
  const scopes = ids.length ? await db('user_services').whereIn('user_id', ids).select('user_id', 'service_id') : [];
  const byUser = new Map<number, string[]>();
  for (const scope of scopes as { user_id: number; service_id: string }[]) {
    const list = byUser.get(scope.user_id) ?? [];
    list.push(scope.service_id);
    byUser.set(scope.user_id, list);
  }
  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.full_name,
    photoData: row.photo_data ?? null,
    role: row.role,
    staffCategory: row.role === 'staff' ? row.staff_category : null,
    status: row.status,
    mustChangePassword: Boolean(row.must_change_password),
    serviceIds: byUser.get(row.id) ?? [],
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

async function assertServicesExist(serviceIds: string[]): Promise<void> {
  if (!serviceIds.length) return;
  const found = await db('services').whereIn('id', serviceIds).pluck('id');
  const missing = serviceIds.filter((id) => !(found as string[]).includes(id));
  if (missing.length) throw badRequest(`Unknown service(s): ${missing.join(', ')}`);
}

async function assertAdminCoverage(
  target: UserRecord,
  nextRole: Role,
  nextStatus: 'active' | 'inactive',
  trx: Knex.Transaction,
): Promise<void> {
  if (target.role !== 'admin' || (nextRole === 'admin' && nextStatus === 'active')) return;
  const admins = await trx('users')
    .where({ role: 'admin', status: 'active' })
    .forUpdate()
    .pluck('id');
  if (admins.length <= 1) throw conflict('At least one active administrator must remain.');
}

usersRouter.get(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req.query, 50);
    const search = String(req.query.q ?? '').trim();
    const base = db<UserRecord>('users');
    if (search) base.where((builder) => builder
      .whereRaw('full_name LIKE ?', [`%${search}%`])
      .orWhereRaw('username LIKE ?', [`%${search}%`])
      .orWhereRaw('email LIKE ?', [`%${search}%`]));
    if (req.query.role) base.whereRaw('role = ?', [String(req.query.role)]);
    if (req.query.status) base.whereRaw('status = ?', [String(req.query.status)]);
    if (req.query.staffCategory) {
      const category = String(req.query.staffCategory);
      if (category === 'unassigned') {
        base.where({ role: 'staff', staff_category: null });
      } else {
        const parsed = staffCategoryEnum.safeParse(category);
        if (!parsed.success) throw badRequest('Unknown staff category.');
        base.where({ role: 'staff', staff_category: parsed.data });
      }
    }
    const countRow = await base.clone().count<{ count: string }>('id as count').first();
    const rows = await base.clone().orderBy('full_name', 'asc').limit(pageSize).offset(offset);
    const total = Number(countRow?.count ?? 0);
    res.json({ data: await present(rows), meta: buildMeta(page, pageSize, total) });
  }),
);

usersRouter.get(
  '/services',
  asyncHandler(async (_req, res) => {
    const rows = await db('services').orderBy('display_order');
    res.json({ data: rows });
  }),
);

usersRouter.post(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, 'Use 3-30 characters: letters, numbers, dot, dash or underscore.'),
      fullName: z.string().trim().min(2).max(150),
      email: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().email().max(190).optional()),
      role: roleEnum.default('staff'),
      staffCategory: staffCategorySchema,
      serviceIds: serviceIdsSchema,
      password: z.string().min(10).max(200).optional(),
      status: statusEnum.default('active'),
    });
    const body = parseBody(schema, req.body);
    const serviceIds = [...new Set(body.serviceIds)];
    await assertServicesExist(serviceIds);
    if (body.role === 'staff' && body.status === 'active' && !serviceIds.length) {
      throw badRequest('Assign at least one service team to every active staff member.');
    }

    const existing = await db('users').where({ username: body.username }).first();
    if (existing) throw conflict('That username is already taken.');

    const temporaryPassword = body.password ?? `630m-${crypto.randomBytes(5).toString('base64url')}A1`;
    const staffCategory = body.role === 'staff' ? body.staffCategory ?? null : null;
    const id = await db.transaction(async (trx) => {
      const [inserted] = await trx('users').insert({
        username: body.username,
        email: body.email ?? null,
        full_name: body.fullName,
        role: body.role,
        staff_category: staffCategory,
        status: body.status,
        password_hash: await bcrypt.hash(temporaryPassword, 12),
        must_change_password: true,
      });
      const userId = Number(inserted);
      if (serviceIds.length) {
        await trx('user_services').insert(serviceIds.map((serviceId) => ({ user_id: userId, service_id: serviceId })));
      }
      await recordAudit({
        action: 'user.created',
        entityType: 'user',
        entityId: userId,
        actor: req.user!,
        request: req,
        detail: { username: body.username, role: body.role, staffCategory, serviceIds },
      }, trx);
      return userId;
    });
    const created = await db<UserRecord>('users').where({ id }).first();
    res.status(201).json({ data: { user: (await present([created!]))[0], temporaryPassword: body.password ? undefined : temporaryPassword } });
  }),
);

usersRouter.patch(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      fullName: z.string().trim().min(2).max(150).optional(),
      email: z.preprocess((v) => (v === '' ? null : v), z.string().trim().email().max(190).nullable().optional()),
      role: roleEnum.optional(),
      staffCategory: staffCategorySchema,
      status: statusEnum.optional(),
      serviceIds: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
    });
    const body = parseBody(schema, req.body);
    const serviceIds = body.serviceIds ? [...new Set(body.serviceIds)] : undefined;
    if (serviceIds) await assertServicesExist(serviceIds);

    await db.transaction(async (trx) => {
      const current = await trx<UserRecord>('users').where({ id }).forUpdate().first();
      if (!current) throw notFound('User not found.');
      if (req.user!.id === id && body.status === 'inactive') throw forbidden('You cannot deactivate your own account.');
      if (req.user!.id === id && body.role && body.role !== 'admin' && current.role === 'admin') {
        throw forbidden('You cannot remove your own administrator access.');
      }

      const nextRole = body.role ?? current.role;
      const nextStatus = body.status ?? current.status;
      const nextServiceIds = serviceIds ?? await trx('user_services').where({ user_id: id }).pluck('service_id');
      if (nextRole === 'staff' && nextStatus === 'active' && !nextServiceIds.length) {
        throw badRequest('Assign at least one service team to every active staff member.');
      }
      await assertAdminCoverage(current, nextRole, nextStatus, trx);
      const staffCategory = nextRole === 'staff'
        ? body.staffCategory !== undefined ? body.staffCategory : current.staff_category
        : null;

      const updates: Record<string, unknown> = { staff_category: staffCategory };
      if (body.fullName !== undefined) updates.full_name = body.fullName;
      if (body.email !== undefined) updates.email = body.email;
      if (body.role !== undefined) updates.role = body.role;
      if (body.status !== undefined) updates.status = body.status;
      await trx('users').where({ id }).update(updates);
      if (serviceIds !== undefined) {
        await trx('user_services').where({ user_id: id }).del();
        if (serviceIds.length) {
          await trx('user_services').insert(serviceIds.map((serviceId) => ({ user_id: id, service_id: serviceId })));
        }
      }
      if (body.status === 'inactive' || body.role !== undefined) {
        await trx('refresh_tokens').where({ user_id: id }).whereNull('revoked_at').update({ revoked_at: new Date() });
        await trx('users').where({ id }).increment('token_version', 1);
      }
      await recordAudit({
        action: 'user.updated',
        entityType: 'user',
        entityId: id,
        actor: req.user!,
        request: req,
        detail: { ...body, staffCategory, ...(serviceIds !== undefined ? { serviceIds } : {}) },
      }, trx);
    });

    const updated = await db<UserRecord>('users').where({ id }).first();
    res.json({ data: (await present([updated!]))[0] });
  }),
);

usersRouter.post(
  '/:id/reset-password',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const user = await db<UserRecord>('users').where({ id }).first();
    if (!user) throw notFound('User not found.');
    const temporaryPassword = `630m-${crypto.randomBytes(5).toString('base64url')}A1`;
    await db.transaction(async (trx) => {
      await trx('users').where({ id }).update({
        password_hash: await bcrypt.hash(temporaryPassword, 12),
        must_change_password: true,
        password_changed_at: new Date(),
        token_version: trx.raw('token_version + 1'),
      });
      await trx('refresh_tokens').where({ user_id: id }).whereNull('revoked_at').update({ revoked_at: new Date() });
      await recordAudit({ action: 'user.password_reset', entityType: 'user', entityId: id, actor: req.user! as AuthUser, request: req }, trx);
    });
    res.json({ data: { temporaryPassword } });
  }),
);
