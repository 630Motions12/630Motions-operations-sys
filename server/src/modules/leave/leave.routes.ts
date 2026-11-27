import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { parseBody, zDate } from '../../lib/validation';
import { requireAdmin, requireAuth } from '../../middleware/auth.middleware';
import { isManager, type AuthUser } from '../../types/auth';
import { findOrThrow, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const leaveRouter = Router();
leaveRouter.use(requireAuth);

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const leaveType = z.enum(['Annual', 'Sick', 'Personal', 'Maternity', 'Paternity', 'Unpaid', 'Other']);

const createSchema = z.object({
  employeeId: zOptionalId,
  startDate: zDate,
  endDate: zDate,
  leaveType,
  reason: z.string().trim().min(5, 'Describe the reason and handover notes.').max(4000),
});

const updateSchema = z.object({
  employeeId: zOptionalId,
  startDate: zDate.optional(),
  endDate: zDate.optional(),
  leaveType: leaveType.optional(),
  reason: z.string().trim().min(5).max(4000).optional(),
});

const decisionSchema = z.object({
  decision: z.enum(['Approved', 'Rejected']),
  note: z.string().trim().max(1000).optional().default(''),
});

interface LeaveRow {
  id: number;
  employee_id: number;
  user_id: number | null;
  start_date: string;
  end_date: string;
  leave_type: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  decided_by: number | null;
  decided_at: string | null;
  decision_note: string | null;
}

const leaveSelection = () =>
  db('leave_requests as l')
    .leftJoin('employees as e', 'e.id', 'l.employee_id')
    .leftJoin('services as s', 's.id', 'e.service_id')
    .leftJoin('users as d', 'd.id', 'l.decided_by')
    .select('l.*', 'e.full_name as employee_name', 's.name as service_name', 'd.full_name as decided_by_name');

const daysBetween = (start: string, end: string): number => Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;

const withDays = (row: Record<string, unknown>) => ({ ...toDto(row), days: daysBetween(String(row.start_date), String(row.end_date)) });

async function employeeForUser(user: AuthUser): Promise<{ id: number }> {
  const employee = await db('employees').where({ user_id: user.id }).first<{ id: number } | undefined>();
  if (!employee) throw conflict('No employee record is linked to your account. Ask an administrator to link it before requesting leave.');
  return employee;
}

function validateDates(start: string, end: string): void {
  if (end < start) throw badRequest('The leave end date cannot be before the start date.');
}

leaveRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = leaveSelection();
    if (!isManager(req.user!)) builder.where('e.user_id', req.user!.id);
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['e.full_name', 'l.reason'],
      filters: { status: 'l.status', leaveType: 'l.leave_type', employeeId: 'l.employee_id' },
      dateRange: { column: 'l.start_date' },
      sortable: ['start_date', 'created_at', 'status'],
      defaultSort: [{ column: 'l.created_at', order: 'desc' }],
      countColumn: 'l.id',
    });
    res.json({ data: rows.map(withDays), meta });
  }),
);

leaveRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await leaveSelection().where('l.id', Number(req.params.id)).first<Record<string, unknown> | undefined>();
    if (!row) throw notFound('Leave request not found.');
    if (!isManager(req.user!) && Number(row.user_id) !== req.user!.id) throw forbidden('You can only view your own leave requests.');
    res.json({ data: withDays(row) });
  }),
);

leaveRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    validateDates(body.startDate, body.endDate);

    let employeeId: number;
    let userId: number | null;
    if (isManager(req.user!)) {
      if (!body.employeeId) throw badRequest('Select an employee for this leave request.');
      const employee = await findOrThrow<{ user_id: number | null }>('employees', body.employeeId, 'Employee');
      employeeId = body.employeeId;
      userId = employee.user_id;
    } else {
      const employee = await employeeForUser(req.user!);
      employeeId = employee.id;
      userId = req.user!.id;
    }

    const [id] = await db('leave_requests').insert({
      ...toDb(body),
      employee_id: employeeId,
      user_id: userId,
      status: 'Pending',
      created_by: req.user!.id,
    });
    const row = await leaveSelection().where('l.id', Number(id)).first();
    await recordAudit({ action: 'leave.requested', entityType: 'leave', entityId: Number(id), actor: req.user!, request: req, detail: { from: body.startDate, to: body.endDate } });
    res.status(201).json({ data: withDays(row!) });
  }),
);

leaveRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(updateSchema, req.body);
    if (!isManager(req.user!) && body.employeeId) throw forbidden('Only administrators can reassign leave requests.');

    await db.transaction(async (trx) => {
      const existing = await trx('leave_requests').where({ id }).forUpdate().first<LeaveRow | undefined>();
      if (!existing) throw notFound('Leave request not found.');
      if (!isManager(req.user!) && Number(existing.user_id) !== req.user!.id) throw forbidden('You can only update your own leave requests.');
      if (existing.status !== 'Pending') throw forbidden('Decided leave requests are locked.');
      validateDates(body.startDate ?? existing.start_date, body.endDate ?? existing.end_date);

      const updates: Record<string, unknown> = { ...toDb(body), updated_at: new Date() };
      if (body.employeeId) {
        const employee = await trx('employees').where({ id: body.employeeId }).forUpdate().first<{ user_id: number | null } | undefined>();
        if (!employee) throw notFound('Employee not found.');
        if (body.employeeId !== existing.employee_id) updates.user_id = employee.user_id;
      }
      await trx('leave_requests').where({ id }).update(updates);
    });

    const row = await leaveSelection().where('l.id', id).first();
    await recordAudit({ action: 'leave.updated', entityType: 'leave', entityId: id, actor: req.user!, request: req });
    res.json({ data: withDays(row!) });
  }),
);

leaveRouter.post(
  '/:id/decision',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(decisionSchema, req.body);
    if (body.decision === 'Rejected' && !body.note) throw conflict('A reason is required when rejecting a leave request.');

    const updated = await db.transaction(async (trx) => {
      const record = await trx('leave_requests').where({ id }).forUpdate().first<LeaveRow | undefined>();
      if (!record) throw notFound('Leave request not found.');
      if (record.status !== 'Pending') throw conflict('This leave request has already been decided.');
      await trx('leave_requests').where({ id }).update({
        status: body.decision,
        decided_by: req.user!.id,
        decided_at: new Date(),
        decision_note: body.note || null,
        updated_at: new Date(),
      });
      return trx('leave_requests').where({ id }).first();
    });

    await recordAudit({ action: `leave.${body.decision.toLowerCase()}`, entityType: 'leave', entityId: id, actor: req.user!, request: req, detail: { note: body.note } });
    res.json({ data: withDays(updated as Record<string, unknown>) });
  }),
);

leaveRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<LeaveRow>('leave_requests', id, 'Leave request');
    if (existing.status !== 'Pending') throw forbidden('Decided leave requests cannot be deleted.');
    if (!isManager(req.user!) && Number(existing.user_id) !== req.user!.id) throw forbidden('You can only delete your own leave requests.');
    await db('leave_requests').where({ id }).del();
    await recordAudit({ action: 'leave.deleted', entityType: 'leave', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);
