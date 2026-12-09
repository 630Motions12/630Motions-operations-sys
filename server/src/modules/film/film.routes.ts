import { randomBytes, randomUUID, pbkdf2, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { requireAuth } from '../../middleware/auth.middleware';

const pbkdf2Async = promisify(pbkdf2);
const TOKEN_TTL_SECONDS = 8 * 60 * 60;
const MAX_BODY_BYTES = 15_000_000;
const COLLECTIONS = [
  'projects', 'cast', 'crew', 'equipment', 'locations', 'contracts', 'schedules', 'production',
  'sceneLogs', 'mediaLogs', 'budgets', 'commitments', 'expenses', 'payments', 'receipts', 'invoices',
  'post', 'campaigns', 'deliverables', 'festivals', 'distribution', 'revenue', 'issues', 'audit',
];
const ROLE_PERMISSIONS: Record<string, Set<string>> = {
  admin: new Set(['read', 'write', 'reports', 'admin', 'finance_approve']),
  manager: new Set(['read', 'write', 'reports']),
  finance: new Set(['read', 'write', 'reports', 'finance_approve']),
  production: new Set(['read', 'write', 'reports']),
  viewer: new Set(['read', 'reports']),
};

type FilmRole = keyof typeof ROLE_PERMISSIONS;
type FilmUser = { username: string; role: FilmRole; active: boolean };
type FilmSession = FilmUser & { expiresAt: number };
type Workspace = Record<string, unknown[] | Record<string, unknown>>;
type FilmDbUser = { username: string; pass_hash: Buffer; salt: Buffer; role: FilmRole; active: boolean };

const sessions = new Map<string, FilmSession>();
const failures = new Map<string, number[]>();

function bearerToken(req: Request): string {
  const value = req.header('authorization') ?? '';
  return value.startsWith('Bearer ') ? value.slice(7) : '';
}

async function currentUser(req: Request): Promise<FilmSession | null> {
  const token = bearerToken(req);
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  const user = await db<FilmUser>('film_users').select('username', 'role', 'active').where({ username: session.username }).first();
  if (!user?.active) {
    sessions.delete(token);
    return null;
  }
  return { ...session, role: user.role, active: user.active };
}

function permit(permission: string): RequestHandler {
  return (req, res, next) => {
    void currentUser(req).then((user) => {
      if (!user) return res.status(401).json({ error: 'Authentication required' });
      if (!ROLE_PERMISSIONS[user.role]?.has(permission)) return res.status(403).json({ error: 'Permission denied' });
      res.locals.filmUser = user;
      next();
    }).catch(next);
  };
}

function actor(res: { locals: Record<string, unknown> }): FilmUser {
  return res.locals.filmUser as FilmUser;
}

async function audit(username: string, action: string, record: string): Promise<void> {
  await db('film_audit').insert({ username, action, record: record.slice(0, 1000) });
}

async function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return Buffer.from(await pbkdf2Async(password, salt, 310_000, 32, 'sha256'));
}

function verifyPassword(password: string, user: FilmDbUser): boolean {
  for (const rounds of [310_000, 260_000]) {
    const candidate = pbkdf2Sync(password, user.salt, rounds, user.pass_hash.length, 'sha256');
    if (candidate.length === user.pass_hash.length && timingSafeEqual(candidate, user.pass_hash)) return true;
  }
  return false;
}

function defaultWorkspace(): Workspace {
  return Object.fromEntries(COLLECTIONS.map((name) => [name, []]));
}

function validateWorkspace(value: unknown): Workspace {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('workspace must be an object');
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > MAX_BODY_BYTES) throw new Error('Workspace too large');
  for (const [key, collection] of Object.entries(value)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(key)) throw new Error('Invalid collection name');
    if (!Array.isArray(collection) && (!collection || typeof collection !== 'object')) throw new Error('Collection values must be arrays or objects');
    if (Array.isArray(collection) && collection.length > 100_000) throw new Error(`Too many records in ${key}`);
  }
  return value as Workspace;
}

function scheduleConflicts(workspace: Workspace): Array<Record<string, unknown>> {
  const schedules = workspace.schedules;
  if (!Array.isArray(schedules)) return [];
  const active = schedules.filter((entry): entry is Record<string, unknown> => {
    if (!entry || typeof entry !== 'object') return false;
    const record = entry as Record<string, unknown>;
    return !['cancelled', 'completed'].includes(String(record.status ?? '').toLowerCase());
  });
  const conflicts: Array<Record<string, unknown>> = [];
  const time = (entry: Record<string, unknown>): number | null => {
    const date = String(entry.date ?? '');
    const clock = String(entry.call ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(clock)) return null;
    const value = Date.parse(`${date}T${clock}:00Z`);
    return Number.isFinite(value) ? value : null;
  };
  for (let i = 0; i < active.length; i += 1) {
    const a = active[i]!;
    if (!a.date || !a.location || !a.call || !a.wrap) continue;
    const aStart = time(a);
    const aEnd = Date.parse(`${String(a.date)}T${String(a.wrap)}:00Z`);
    if (aStart === null || !Number.isFinite(aEnd) || aEnd <= aStart) {
      conflicts.push({ records: [a.id], reason: 'Wrap time must be after call time' });
      continue;
    }
    for (const b of active.slice(i + 1)) {
      if (a.date !== b.date || String(a.location).trim().toLowerCase() !== String(b.location ?? '').trim().toLowerCase()) continue;
      const bStart = time(b);
      const bEnd = Date.parse(`${String(b.date)}T${String(b.wrap ?? '')}:00Z`);
      if (bStart !== null && Number.isFinite(bEnd) && bEnd > bStart && aStart < bEnd && bStart < aEnd) {
        conflicts.push({ records: [a.id, b.id], date: a.date, location: a.location, reason: 'Overlapping shoot bookings at the same location' });
      }
    }
  }
  return conflicts;
}

function moneyMinor(value: unknown, positive: boolean): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || (positive && amount <= 0)) throw new Error(positive ? 'Amount must be greater than zero' : 'Invalid balance');
  const minor = Math.round(amount * 100);
  if (!Number.isSafeInteger(minor)) throw new Error('Amount is outside the supported range');
  return minor;
}

function reportSummary(workspace: Workspace): Record<string, number | string> {
  const rows = (key: string): Array<Record<string, unknown>> => Array.isArray(workspace[key])
    ? (workspace[key] as Array<Record<string, unknown>>).filter((item) => item && typeof item === 'object')
    : [];
  const total = (key: string, field: string): string => rows(key).reduce((sum, row) => sum + Number(row[field] ?? 0), 0).toFixed(2);
  return {
    projects: rows('projects').length, cast: rows('cast').length, crew: rows('crew').length,
    shoot_days: rows('schedules').length, production_reports: rows('production').length,
    approved_budget_ugx: total('budgets', 'approved'), commitments_ugx: total('commitments', 'amount'),
    expenses_ugx: total('expenses', 'amount'), payments_ugx: total('payments', 'amount'),
    deliverables: rows('deliverables').length, festivals: rows('festivals').length,
    distribution_leads: rows('distribution').length, issues: rows('issues').length,
  };
}

function pdfBytes(title: string, lines: string[]): Buffer {
  const esc = (value: unknown) => String(value).replace(/[^\x20-\x7e]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = ['BT', '/F1 10 Tf', '50 790 Td', ...[title, `Generated: ${new Date().toISOString()}`, '', ...lines].flatMap((line, i) => i ? ['0 -15 Td', `(${esc(line).slice(0, 180)}) Tj`] : [`(${esc(line).slice(0, 180)}) Tj`]), 'ET'].join('\n');
  const stream = Buffer.from(content, 'ascii');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n')];
  const offsets = [0];
  let length = chunks[0]!.length;
  objects.forEach((object, index) => {
    offsets.push(length);
    const chunk = Buffer.from(`${index + 1} 0 obj\n${object}\nendobj\n`);
    chunks.push(chunk); length += chunk.length;
  });
  offsets.push(length);
  const streamObject = Buffer.concat([Buffer.from(`5 0 obj\n<< /Length ${stream.length} >>\nstream\n`), stream, Buffer.from('\nendstream\nendobj\n')]);
  chunks.push(streamObject); length += streamObject.length;
  const xrefOffset = length;
  chunks.push(Buffer.from(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`));
  return Buffer.concat(chunks);
}

const router = Router();
router.get('/health', (_req, res) => res.json({ status: 'ok', service: 'FPMS API', database: 'postgres', version: 3 }));

// Exchange a valid CRM session for an FPMS session. This keeps film access on
// the CRM sign-in screen and limits access to administrators and the film,
// photography, and videography teams.
router.post('/crm-session', requireAuth, asyncHandler(async (req, res) => {
  const crmUser = req.user!;
  const serviceIds = crmUser.serviceIds ?? [];
  const allowedServices = serviceIds.length
    ? await db('services').whereIn('id', serviceIds).select('name')
    : [];
  const isFilmTeam = allowedServices.some(({ name }) => /film production|photograph|videograph/i.test(String(name)));
  if (crmUser.role !== 'admin' && !isFilmTeam) return res.status(403).json({ error: 'Your CRM account is not assigned to the film, photography, or videography teams.' });

  const role: FilmRole = crmUser.role === 'admin' ? 'admin' : crmUser.role === 'manager' ? 'manager' : 'production';
  const token = randomBytes(36).toString('base64url');
  const username = crmUser.email || crmUser.username;
  sessions.set(token, { username, role, active: true, expiresAt: Date.now() + TOKEN_TTL_SECONDS * 1000 });
  await audit(username, 'CRM session connected', `CRM user ${crmUser.id}`);
  return res.json({ token, username, fullName: crmUser.fullName, role, expires_in: TOKEN_TTL_SECONDS });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const ip = req.ip ?? 'unknown';
  const now = Date.now();
  const attempts = (failures.get(ip) ?? []).filter((stamp) => now - stamp < 600_000);
  if (attempts.length >= 8) return res.status(429).json({ error: 'Too many login attempts. Wait 10 minutes and try again.' });
  const username = String(req.body?.username ?? '').slice(0, 120);
  const password = String(req.body?.password ?? '');
  const user = await db<FilmDbUser>('film_users').where({ username }).first();
  if (!user || !user.active || !verifyPassword(password, user)) {
    attempts.push(now); failures.set(ip, attempts);
    await new Promise((resolve) => setTimeout(resolve, 150));
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  failures.delete(ip);
  const token = randomBytes(36).toString('base64url');
  sessions.set(token, { username: user.username, role: user.role, active: true, expiresAt: now + TOKEN_TTL_SECONDS * 1000 });
  await audit(username, 'Login', 'Session created');
  return res.json({ token, username, role: user.role, permissions: [...ROLE_PERMISSIONS[user.role]!].sort(), expires_in: TOKEN_TTL_SECONDS });
}));

router.post('/logout', permit('read'), asyncHandler(async (req, res) => {
  const user = actor(res);
  sessions.delete(bearerToken(req));
  await audit(user.username, 'Logout', 'Session closed');
  res.json({ ok: true });
}));

router.get('/workspace', permit('read'), asyncHandler(async (_req, res) => {
  const row = await db('film_workspace').where({ id: 1 }).first<{ payload: Workspace; updated_at: Date | string; version: number }>();
  res.json({ workspace: row?.payload ?? defaultWorkspace(), updated: row?.updated_at ?? null, version: row?.version ?? 0 });
}));

router.put('/workspace', permit('write'), asyncHandler(async (req, res) => {
  const user = actor(res);
  let workspace: Workspace;
  try { workspace = validateWorkspace(req.body?.workspace); }
  catch (error) { return res.status(400).json({ error: (error as Error).message }); }
  const conflicts = scheduleConflicts(workspace);
  if (conflicts.length) return res.status(409).json({ error: 'Scheduling conflicts detected', conflicts });
  await db('film_workspace').insert({ id: 1, payload: JSON.stringify(workspace), updated_at: db.fn.now(), version: 1 })
    .onConflict('id').merge({ payload: JSON.stringify(workspace), updated_at: db.fn.now(), version: db.raw('film_workspace.version + 1') });
  await audit(user.username, 'Workspace saved', 'Full workspace snapshot');
  return res.json({ ok: true });
}));

router.delete('/workspace', permit('admin'), asyncHandler(async (_req, res) => {
  const user = actor(res);
  await db('film_workspace').where({ id: 1 }).update({ payload: JSON.stringify(defaultWorkspace()), updated_at: db.fn.now(), version: db.raw('version + 1') });
  await audit(user.username, 'Workspace reset', 'Workspace cleared');
  res.json({ ok: true });
}));

router.get('/audit', permit('admin'), asyncHandler(async (_req, res) => {
  const rows = await db('film_audit').select('username', 'action', 'record', 'created_at as created').orderBy('id', 'desc').limit(500);
  res.json({ audit: rows });
}));

router.get('/finance/ledger', permit('reports'), asyncHandler(async (_req, res) => {
  const entries = await db('film_ledger_entries').orderBy([{ column: 'entry_date', order: 'desc' }, { column: 'id', order: 'desc' }]).limit(5000);
  res.json({ entries });
}));

router.get('/finance/trial-balance', permit('reports'), asyncHandler(async (_req, res) => {
  const rows = await db('film_ledger_entries').select('debit_account', 'credit_account', 'amount_minor');
  const totals: Record<string, { debit_minor: number; credit_minor: number }> = {};
  for (const row of rows) {
    (totals[row.debit_account] ??= { debit_minor: 0, credit_minor: 0 }).debit_minor += Number(row.amount_minor);
    (totals[row.credit_account] ??= { debit_minor: 0, credit_minor: 0 }).credit_minor += Number(row.amount_minor);
  }
  const accounts = Object.values(totals);
  const total_debit_minor = accounts.reduce((sum, row) => sum + row.debit_minor, 0);
  const total_credit_minor = accounts.reduce((sum, row) => sum + row.credit_minor, 0);
  res.json({ accounts: totals, total_debit_minor, total_credit_minor, balanced: total_debit_minor === total_credit_minor });
}));

router.get('/finance/reconciliation', permit('reports'), asyncHandler(async (_req, res) => {
  const reconciliations = await db('film_reconciliations').orderBy('id', 'desc').limit(500);
  res.json({ reconciliations });
}));

router.get('/reports/summary', permit('reports'), asyncHandler(async (_req, res) => {
  const row = await db('film_workspace').where({ id: 1 }).first<{ payload: Workspace }>();
  res.json({ summary: reportSummary(row?.payload ?? defaultWorkspace()) });
}));

router.post('/reports/:type', permit('reports'), asyncHandler(async (req, res) => {
  const user = actor(res);
  const { type } = req.params;
  const row = await db('film_workspace').where({ id: 1 }).first<{ payload: Workspace }>();
  const summary = reportSummary(row?.payload ?? defaultWorkspace());
  const [snapshot] = await db('film_report_snapshots').insert({
    report_type: type, filters: JSON.stringify(req.body?.filters ?? {}), payload: JSON.stringify(summary), generated_by: user.username,
  }).returning('id');
  const lines = Object.entries(summary).map(([key, value]) => `${key}: ${value}`);
  await audit(user.username, 'Report generated', `${type} snapshot ${snapshot.id}`);
  const pdf = pdfBytes(`FPMS ${type} report`, lines);
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="fpms-${type}-report.pdf"`).set('Cache-Control', 'no-store').send(pdf);
}));

router.post('/admin/users', permit('admin'), asyncHandler(async (req, res) => {
  const actorUser = actor(res);
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const role = String(req.body?.role ?? 'viewer') as FilmRole;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(username)) return res.status(400).json({ error: 'A valid email username is required' });
  if (password.length < 12) return res.status(400).json({ error: 'Password must be at least 12 characters' });
  if (!ROLE_PERMISSIONS[role]) return res.status(400).json({ error: 'Invalid role' });
  const salt = randomBytes(16);
  const pass_hash = await derivePassword(password, salt);
  try {
    await db('film_users').insert({ username, pass_hash, salt, role, active: true });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return res.status(409).json({ error: 'User already exists' });
    throw error;
  }
  await audit(actorUser.username, 'User created', `${username} (${role})`);
  return res.status(201).json({ ok: true, username, role });
}));

router.post('/admin/password-reset', asyncHandler(async (req, res) => {
  const expected = process.env.FPMS_RECOVERY_KEY ?? '';
  if (!expected || String(req.body?.recovery_key ?? '') !== expected) return res.status(403).json({ error: 'Password reset is disabled; configure FPMS_RECOVERY_KEY before server start' });
  const username = String(req.body?.username ?? process.env.FPMS_ADMIN_USER ?? 'waiswajonathan@gmail.com');
  const password = String(req.body?.new_password ?? '');
  if (password.length < 12) return res.status(400).json({ error: 'New password must be at least 12 characters' });
  const salt = randomBytes(16);
  const pass_hash = await derivePassword(password, salt);
  const updated = await db('film_users').where({ username }).update({ pass_hash, salt, active: true });
  if (!updated) return res.status(404).json({ error: 'User not found' });
  sessions.clear();
  await audit('system', 'Admin password reset', username);
  return res.json({ ok: true });
}));

const reconciliationSchema = z.object({
  account_name: z.string().trim().min(1).max(120),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  statement_balance: z.union([z.number(), z.string()]),
  book_balance: z.union([z.number(), z.string()]),
});

router.post('/finance/reconciliation', permit('finance_approve'), asyncHandler(async (req, res) => {
  const user = actor(res);
  const parsed = reconciliationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid reconciliation details' });
  try {
    const statement = moneyMinor(parsed.data.statement_balance, false);
    const book = moneyMinor(parsed.data.book_balance, false);
    const difference = statement - book;
    const status = difference === 0 ? 'matched' : 'unmatched';
    await db('film_reconciliations').insert({
      account_name: parsed.data.account_name, period: parsed.data.period,
      statement_balance_minor: statement, book_balance_minor: book, difference_minor: difference,
      status, created_by: user.username,
    });
    await audit(user.username, 'Bank reconciliation recorded', `${parsed.data.account_name} ${parsed.data.period} ${status}`);
    return res.status(201).json({ ok: true, difference_minor: difference, status });
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
}));

router.post('/finance/periods/close', permit('finance_approve'), asyncHandler(async (req, res) => {
  const user = actor(res);
  const period = String(req.body?.period ?? '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return res.status(400).json({ error: 'Period must use YYYY-MM' });
  await db('film_finance_periods').insert({ period, status: 'closed', closed_by: user.username, closed_at: db.fn.now() })
    .onConflict('period').merge({ status: 'closed', closed_by: user.username, closed_at: db.fn.now() });
  await audit(user.username, 'Financial period closed', period);
  return res.json({ ok: true, period, status: 'closed' });
}));

const ledgerSchema = z.object({
  project: z.string().min(1).max(190), entry_ref: z.string().min(1).max(100), description: z.string().min(1).max(500),
  debit_account: z.string().min(1).max(190), credit_account: z.string().min(1).max(190),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), amount: z.union([z.number(), z.string()]),
  currency: z.string().optional(), source_ref: z.string().optional(),
});

router.post('/finance/ledger', permit('finance_approve'), asyncHandler(async (req, res) => {
  const user = actor(res);
  const parsed = ledgerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid ledger entry' });
  if (parsed.data.debit_account === parsed.data.credit_account) return res.status(400).json({ error: 'Debit and credit accounts must differ' });
  const date = new Date(`${parsed.data.entry_date}T00:00:00.000Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== parsed.data.entry_date) return res.status(400).json({ error: 'Invalid entry date' });
  let amount: number;
  try { amount = moneyMinor(parsed.data.amount, true); }
  catch (error) { return res.status(400).json({ error: (error as Error).message }); }
  const trx = await db.transaction();
  try {
    const period = parsed.data.entry_date.slice(0, 7);
    const closed = await trx('film_finance_periods').where({ period, status: 'closed' }).first();
    if (closed) { await trx.rollback(); return res.status(409).json({ error: 'Financial period is closed; reopen it through an authorised accounting procedure' }); }
    await trx('film_ledger_entries').insert({
      entry_ref: parsed.data.entry_ref, project: parsed.data.project, entry_date: parsed.data.entry_date,
      description: parsed.data.description, debit_account: parsed.data.debit_account, credit_account: parsed.data.credit_account,
      amount_minor: amount, currency: String(parsed.data.currency ?? 'UGX').slice(0, 3), source_ref: parsed.data.source_ref ?? null, created_by: user.username,
    });
    await trx.commit();
  } catch (error) {
    await trx.rollback();
    if ((error as { code?: string }).code === '23505') return res.status(409).json({ error: 'Ledger reference already exists' });
    throw error;
  }
  await audit(user.username, 'Ledger entry posted', parsed.data.entry_ref);
  return res.status(201).json({ ok: true, entry_ref: parsed.data.entry_ref, amount_minor: amount });
}));

export const filmRouter = router;
