import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { parseBody, zEmail, zOptionalDate, zOptionalMoney, zOptionalText } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { assertReferenced, findOrThrow, nextCode, paginateQuery, rowsToDto, toDb, toDto, toSnakeKey } from '../resources/helpers';

export const peopleRouter = Router();
peopleRouter.use(requireAuth);

const CV_DIR = path.resolve(__dirname, '../../../var/uploads/cvs');
const CV_EXTENSIONS = new Set(['.pdf', '.doc', '.docx']);
const MAX_PHOTO_CHARS = 1_800_000;
const PHOTO_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const photoSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  z
    .string()
    .max(MAX_PHOTO_CHARS, 'The photo is too large. Choose an image smaller than 1.3 MB.')
    .refine((value) => PHOTO_PATTERN.test(value), 'Upload a JPEG, PNG or WebP image.')
    .nullable()
    .optional(),
);

const baseSchema = {
  employeeNo: zOptionalText(30),
  userId: zOptionalId,
  fullName: z.string().trim().min(2).max(150),
  position: zOptionalText(120),
  serviceId: zOptionalText(30),
  email: zEmail,
  phone: zOptionalText(50),
  dateOfBirth: zOptionalDate,
  nationalId: zOptionalText(40),
  address: zOptionalText(255),
  emergencyContactName: zOptionalText(150),
  emergencyContactPhone: zOptionalText(50),
  employmentStatus: z.enum(['Active', 'On Leave', 'Contract', 'Inactive']).default('Active'),
  hireDate: zOptionalDate,
  nssfNumber: zOptionalText(40),
  tinNumber: zOptionalText(40),
  bankAccount: zOptionalText(80),
  baseSalary: zOptionalMoney,
  photoData: photoSchema,
  notes: zOptionalText(4000),
};

const createSchema = z.object(baseSchema);
const updateSchema = z.object({
  employeeNo: baseSchema.employeeNo,
  userId: baseSchema.userId,
  fullName: baseSchema.fullName.optional(),
  position: baseSchema.position,
  serviceId: baseSchema.serviceId,
  email: baseSchema.email,
  phone: baseSchema.phone,
  dateOfBirth: baseSchema.dateOfBirth,
  nationalId: baseSchema.nationalId,
  address: baseSchema.address,
  emergencyContactName: baseSchema.emergencyContactName,
  emergencyContactPhone: baseSchema.emergencyContactPhone,
  employmentStatus: baseSchema.employmentStatus.optional(),
  hireDate: baseSchema.hireDate,
  nssfNumber: baseSchema.nssfNumber,
  tinNumber: baseSchema.tinNumber,
  bankAccount: baseSchema.bankAccount,
  baseSalary: baseSchema.baseSalary,
  photoData: baseSchema.photoData,
  notes: baseSchema.notes,
});

const selfUpdateSchema = z.object({
  email: baseSchema.email,
  phone: baseSchema.phone,
  dateOfBirth: baseSchema.dateOfBirth,
  nationalId: baseSchema.nationalId,
  address: baseSchema.address,
  emergencyContactName: baseSchema.emergencyContactName,
  emergencyContactPhone: baseSchema.emergencyContactPhone,
  photoData: baseSchema.photoData,
});

const LIST_COLUMNS = [
  'e.id',
  'e.employee_no',
  'e.user_id',
  'e.full_name',
  'e.position',
  'e.service_id',
  'e.email',
  'e.phone',
  'e.date_of_birth',
  'e.national_id',
  'e.address',
  'e.emergency_contact_name',
  'e.emergency_contact_phone',
  'e.employment_status',
  'e.hire_date',
  'e.nssf_number',
  'e.tin_number',
  'e.bank_account',
  'e.base_salary',
  'e.photo_size',
  'e.cv_file_name',
  'e.cv_uploaded_at',
  'e.notes',
  'e.created_at',
  'e.updated_at',
  's.name as service_name',
  'u.username as linked_username',
];

const employeeSelection = () =>
  db('employees as e')
    .leftJoin('services as s', 's.id', 'e.service_id')
    .leftJoin('users as u', 'u.id', 'e.user_id')
    .select(LIST_COLUMNS);

const withProfile = (row: Record<string, unknown>): Record<string, unknown> => ({
  ...toDto(row),
  hasCv: Boolean(row.cv_file_name),
});

const selfColumns = [
  'e.id',
  'e.employee_no',
  'e.user_id',
  'e.full_name',
  'e.position',
  'e.service_id',
  'e.email',
  'e.phone',
  'e.date_of_birth',
  'e.national_id',
  'e.address',
  'e.emergency_contact_name',
  'e.emergency_contact_phone',
  'e.employment_status',
  'e.hire_date',
  'e.photo_data',
  'e.photo_size',
  'e.cv_file_name',
  'e.cv_uploaded_at',
  's.name as service_name',
];

const photoSize = (photo: string | null | undefined): number | null => (photo ? photo.length : null);

function safeCvName(raw: string | undefined): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(raw ?? '');
    } catch {
      return raw ?? '';
    }
  })();
  const base = path.basename(decoded).replace(/[^A-Za-z0-9._()\-\s]/g, '_').trim();
  return (base || 'cv.pdf').slice(0, 200);
}

async function storeCv(employeeId: number, currentStored: string | null, file: Buffer, originalName: string): Promise<{ fileName: string; storedName: string }> {
  if (!file.length) throw badRequest('Choose a CV file to upload.');
  const fileName = safeCvName(originalName);
  const extension = path.extname(fileName).toLowerCase();
  if (!CV_EXTENSIONS.has(extension)) throw badRequest('Upload the CV as a PDF, DOC or DOCX file.');

  await fs.mkdir(CV_DIR, { recursive: true });
  const storedName = `${crypto.randomUUID()}${extension}`;
  await fs.writeFile(path.join(CV_DIR, storedName), file);
  await db('employees').where({ id: employeeId }).update({
    cv_file_name: fileName,
    cv_stored_name: storedName,
    cv_uploaded_at: new Date(),
    updated_at: new Date(),
  });
  if (currentStored) await fs.unlink(path.join(CV_DIR, path.basename(currentStored))).catch(() => undefined);
  return { fileName, storedName };
}

async function findEmployeeByUser(userId: number) {
  return db('employees as e')
    .leftJoin('services as s', 's.id', 'e.service_id')
    .select([...selfColumns, 'e.cv_stored_name'])
    .where('e.user_id', userId)
    .first();
}

peopleRouter.get(
  '/options',
  requireManager,
  asyncHandler(async (_req, res) => {
    const rows = await db('employees as e')
      .leftJoin('services as s', 's.id', 'e.service_id')
      .select('e.id', 'e.employee_no', 'e.full_name', 'e.service_id', 'e.employment_status', 's.name as service_name')
      .orderBy('e.full_name');
    res.json({ data: rowsToDto(rows) });
  }),
);

peopleRouter.get(
  '/me',
  asyncHandler(async (req, res) => {
    const row = await findEmployeeByUser(req.user!.id);
    if (!row) {
      res.json({ data: null });
      return;
    }
    res.json({ data: withProfile(row as Record<string, unknown>) });
  }),
);

peopleRouter.patch(
  '/me',
  asyncHandler(async (req, res) => {
    const employee = await findEmployeeByUser(req.user!.id);
    if (!employee) throw notFound('No employee record is linked to your account. Ask an administrator to create one.');
    const body = parseBody(selfUpdateSchema, req.body);
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const updates: Record<string, unknown> = {};
    const selfFields = ['email', 'phone', 'dateOfBirth', 'nationalId', 'address', 'emergencyContactName', 'emergencyContactPhone'] as const;
    for (const key of selfFields) {
      if (body[key] !== undefined) updates[toSnakeKey(key)] = body[key];
      else if (raw[key] !== undefined) updates[toSnakeKey(key)] = null;
    }
    if (body.photoData !== undefined) {
      updates.photo_data = body.photoData;
      updates.photo_size = photoSize(body.photoData);
    }
    if (Object.keys(updates).length) await db('employees').where({ id: employee.id }).update({ ...updates, updated_at: new Date() });
    const row = await findEmployeeByUser(req.user!.id);
    await recordAudit({ action: 'employee.profile_updated', entityType: 'employee', entityId: Number(employee.id), actor: req.user!, request: req });
    res.json({ data: withProfile(row as Record<string, unknown>) });
  }),
);

peopleRouter.put(
  '/me/cv',
  express.raw({ type: () => true, limit: '8mb' }),
  asyncHandler(async (req, res) => {
    const employee = await findEmployeeByUser(req.user!.id);
    if (!employee) throw notFound('No employee record is linked to your account.');
    const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const saved = await storeCv(Number(employee.id), employee.cv_stored_name as string | null, file, req.get('x-file-name') ?? 'cv.pdf');
    await recordAudit({ action: 'employee.cv_uploaded', entityType: 'employee', entityId: Number(employee.id), actor: req.user!, request: req, detail: { fileName: saved.fileName } });
    res.json({ data: { fileName: saved.fileName } });
  }),
);

peopleRouter.delete(
  '/me/cv',
  asyncHandler(async (req, res) => {
    const employee = await findEmployeeByUser(req.user!.id);
    if (!employee) throw notFound('No employee record is linked to your account.');
    if (employee.cv_stored_name) {
      await fs.unlink(path.join(CV_DIR, path.basename(String(employee.cv_stored_name)))).catch(() => undefined);
    }
    await db('employees').where({ id: employee.id }).update({ cv_file_name: null, cv_stored_name: null, cv_uploaded_at: null, updated_at: new Date() });
    await recordAudit({ action: 'employee.cv_removed', entityType: 'employee', entityId: Number(employee.id), actor: req.user!, request: req });
    res.status(204).end();
  }),
);

peopleRouter.get(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const builder = employeeSelection();
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['e.full_name', 'e.position', 'e.employee_no', 'e.email', 'e.phone'],
      filters: { employmentStatus: 'e.employment_status', serviceId: 'e.service_id' },
      sortable: ['full_name', 'employee_no', 'hire_date', 'created_at'],
      defaultSort: [{ column: 'e.full_name', order: 'asc' }],
      countColumn: 'e.id',
    });
    res.json({ data: rows.map((row) => withProfile(row as Record<string, unknown>)), meta });
  }),
);

peopleRouter.get(
  '/:id/cv',
  asyncHandler(async (req, res) => {
    const employee = await db('employees').where({ id: Number(req.params.id) }).first<Record<string, unknown> | undefined>();
    if (!employee) throw notFound('Employee not found.');
    const isSelf = Number(employee.user_id) === req.user!.id;
    if (!isSelf && req.user!.role !== 'admin') throw forbidden('You can only open your own CV.');
    if (!employee.cv_stored_name) throw notFound('No CV has been uploaded for this employee.');
    const filePath = path.join(CV_DIR, path.basename(String(employee.cv_stored_name)));
    try {
      await fs.access(filePath);
    } catch {
      throw notFound('The CV file is missing from storage. Upload it again.');
    }
    res.download(filePath, String(employee.cv_file_name ?? 'cv.pdf'));
  }),
);

peopleRouter.put(
  '/:id/cv',
  requireAdmin,
  express.raw({ type: () => true, limit: '8mb' }),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const employee = await findOrThrow<{ id: number; full_name: string; cv_stored_name: string | null }>('employees', id, 'Employee');
    const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const saved = await storeCv(id, employee.cv_stored_name, file, req.get('x-file-name') ?? 'cv.pdf');
    await recordAudit({ action: 'employee.cv_uploaded', entityType: 'employee', entityId: id, actor: req.user!, request: req, detail: { fileName: saved.fileName } });
    res.json({ data: { fileName: saved.fileName } });
  }),
);

peopleRouter.delete(
  '/:id/cv',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const employee = await findOrThrow<{ id: number; cv_stored_name: string | null }>('employees', id, 'Employee');
    if (employee.cv_stored_name) {
      await fs.unlink(path.join(CV_DIR, path.basename(employee.cv_stored_name))).catch(() => undefined);
    }
    await db('employees').where({ id }).update({ cv_file_name: null, cv_stored_name: null, cv_uploaded_at: null, updated_at: new Date() });
    await recordAudit({ action: 'employee.cv_removed', entityType: 'employee', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);

peopleRouter.get(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const row = await employeeSelection().select('e.photo_data').where('e.id', Number(req.params.id)).first();
    if (!row) throw notFound('Employee not found.');
    res.json({ data: withProfile(row as Record<string, unknown>) });
  }),
);

peopleRouter.post(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    await assertReferenced('users', body.userId, 'Linked user');
    await assertReferenced('services', body.serviceId, 'Service line');
    const employeeNo = body.employeeNo || (await nextCode('EMP', 'employees', 'employee_no', false));
    const [id] = await db('employees').insert({
      ...toDb(body),
      employee_no: employeeNo,
      photo_size: photoSize(body.photoData),
      created_by: req.user!.id,
    });
    const row = await employeeSelection().select('e.photo_data').where('e.id', Number(id)).first();
    await recordAudit({ action: 'employee.created', entityType: 'employee', entityId: Number(id), actor: req.user!, request: req, detail: { name: body.fullName, employeeNo } });
    res.status(201).json({ data: withProfile(row as Record<string, unknown>) });
  }),
);

peopleRouter.patch(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('employees', id, 'Employee');
    const body = parseBody(updateSchema, req.body);
    await assertReferenced('users', body.userId, 'Linked user');
    await assertReferenced('services', body.serviceId, 'Service line');
    const updates = toDb(body);
    if (body.photoData !== undefined) updates.photo_size = photoSize(body.photoData);
    if (Object.keys(updates).length) await db('employees').where({ id }).update({ ...updates, updated_at: new Date() });
    const row = await employeeSelection().select('e.photo_data').where('e.id', id).first();
    await recordAudit({ action: 'employee.updated', entityType: 'employee', entityId: id, actor: req.user!, request: req });
    res.json({ data: withProfile(row as Record<string, unknown>) });
  }),
);

peopleRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const employee = await findOrThrow<{ full_name: string; cv_stored_name: string | null }>('employees', id, 'Employee');
    const [attendance] = await db('attendance_records').where({ employee_id: id }).count<[{ count: string }]>('id as count');
    const [leave] = await db('leave_requests').where({ employee_id: id }).count<[{ count: string }]>('id as count');
    const [payroll] = await db('payroll_records').where({ employee_id: id }).count<[{ count: string }]>('id as count');
    if (Number(attendance.count) + Number(leave.count) + Number(payroll.count) > 0) {
      throw conflict('This employee has attendance, leave or payroll history. Set the employment status to Inactive instead.');
    }
    if (employee.cv_stored_name) {
      await fs.unlink(path.join(CV_DIR, path.basename(employee.cv_stored_name))).catch(() => undefined);
    }
    await db('employees').where({ id }).del();
    await recordAudit({ action: 'employee.deleted', entityType: 'employee', entityId: id, actor: req.user!, request: req, detail: { name: employee.full_name } });
    res.status(204).end();
  }),
);
