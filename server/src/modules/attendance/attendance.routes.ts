import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { parseBody, zDate, zOptionalText, zOptionalTime } from '../../lib/validation';
import { requireAuth, requireManager } from '../../middleware/auth.middleware';
import { isManager, type AuthUser } from '../../types/auth';
import { findOrThrow, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const attendanceRouter = Router();
attendanceRouter.use(requireAuth);

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const createSchema = z.object({
  employeeId: zOptionalId,
  date: zDate,
  status: z.enum(['Present', 'Late', 'Absent', 'Remote']),
  checkIn: zOptionalTime,
  checkOut: zOptionalTime,
  notes: zOptionalText(500),
});

const updateSchema = createSchema.partial();

interface AttendanceRow {
  id: number;
  employee_id: number;
  user_id: number | null;
  attendance_date: string;
  status: string;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
}

const attendanceSelection = () =>
  db('attendance_records as a')
    .leftJoin('employees as e', 'e.id', 'a.employee_id')
    .leftJoin('services as s', 's.id', 'e.service_id')
    .select('a.*', 'e.full_name as employee_name', 's.name as service_name');

async function employeeForUser(user: AuthUser): Promise<{ id: number; full_name: string; user_id: number | null }> {
  const employee = await db('employees').where({ user_id: user.id }).first<{ id: number; full_name: string; user_id: number | null } | undefined>();
  if (!employee) throw conflict('No employee record is linked to your account. Ask an administrator to link it before recording attendance.');
  return employee;
}

function validateTimes(checkIn?: string | null, checkOut?: string | null): void {
  if (checkIn && checkOut && checkOut <= checkIn) throw badRequest('Check-out time must be later than check-in time.');
}

attendanceRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = attendanceSelection();
    if (!isManager(req.user!)) builder.where('e.user_id', req.user!.id);
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['e.full_name'],
      filters: { status: 'a.status', employeeId: 'a.employee_id', date: 'a.attendance_date' },
      dateRange: { column: 'a.attendance_date' },
      sortable: ['attendance_date', 'created_at'],
      defaultSort: [{ column: 'a.attendance_date', order: 'desc' }],
      countColumn: 'a.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

attendanceRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await attendanceSelection().where('a.id', Number(req.params.id)).first<Record<string, unknown> | undefined>();
    if (!row) throw notFound('Attendance record not found.');
    if (!isManager(req.user!) && Number(row.user_id) !== req.user!.id) throw forbidden('You can only view your own attendance.');
    res.json({ data: toDto(row) });
  }),
);

attendanceRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    validateTimes(body.checkIn, body.checkOut);

    let employeeId: number;
    let userId: number | null;
    if (isManager(req.user!)) {
      if (!body.employeeId) throw badRequest('Select an employee for this attendance record.');
      const employee = await findOrThrow<{ user_id: number | null }>('employees', body.employeeId, 'Employee');
      employeeId = body.employeeId;
      userId = employee.user_id;
    } else {
      const employee = await employeeForUser(req.user!);
      employeeId = employee.id;
      userId = req.user!.id;
    }

    const duplicate = await db('attendance_records').where({ employee_id: employeeId, attendance_date: body.date }).first();
    if (duplicate) throw conflict('Attendance has already been recorded for this employee on this date.');

    const [id] = await db('attendance_records').insert({
      ...toDb(body),
      employee_id: employeeId,
      user_id: userId,
      created_by: req.user!.id,
    });
    const row = await attendanceSelection().where('a.id', Number(id)).first();
    await recordAudit({ action: 'attendance.created', entityType: 'attendance', entityId: Number(id), actor: req.user!, request: req, detail: { date: body.date, status: body.status } });
    res.status(201).json({ data: toDto(row!) });
  }),
);

attendanceRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(updateSchema, req.body);
    if (!isManager(req.user!) && body.employeeId) throw forbidden('Only administrators can reassign attendance records.');

    await db.transaction(async (trx) => {
      const existing = await trx('attendance_records').where({ id }).forUpdate().first<AttendanceRow | undefined>();
      if (!existing) throw notFound('Attendance record not found.');
      if (!isManager(req.user!) && Number(existing.user_id) !== req.user!.id) throw forbidden('You can only update your own attendance.');

      const checkIn = body.checkIn ?? existing.check_in;
      const checkOut = body.checkOut ?? existing.check_out;
      validateTimes(checkIn, checkOut);

      const employeeId = body.employeeId ?? existing.employee_id;
      const date = body.date ?? existing.attendance_date;
      const duplicate = await trx('attendance_records').where({ employee_id: employeeId, attendance_date: date }).whereNot({ id }).first();
      if (duplicate) throw conflict('Attendance has already been recorded for this employee on this date.');

      const updates: Record<string, unknown> = { ...toDb(body), updated_at: new Date() };
      if (body.employeeId) {
        const employee = await trx('employees').where({ id: body.employeeId }).forUpdate().first<{ user_id: number | null } | undefined>();
        if (!employee) throw notFound('Employee not found.');
        if (body.employeeId !== existing.employee_id) updates.user_id = employee.user_id;
      }
      await trx('attendance_records').where({ id }).update(updates);
    });

    const row = await attendanceSelection().where('a.id', id).first();
    await recordAudit({ action: 'attendance.updated', entityType: 'attendance', entityId: id, actor: req.user!, request: req });
    res.json({ data: toDto(row!) });
  }),
);

attendanceRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<AttendanceRow>('attendance_records', id, 'Attendance record');
    if (!isManager(req.user!) && Number(existing.user_id) !== req.user!.id) throw forbidden('You can only delete your own attendance.');
    await db('attendance_records').where({ id }).del();
    await recordAudit({ action: 'attendance.deleted', entityType: 'attendance', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);
