import { Router } from 'express';
import type { Knex } from 'knex';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { round2 } from '../../lib/http';
import { calculatePayrollTotals, calculateStatutory } from '../../lib/payroll';
import { parseBody, zDate, zMonth, zOptionalDate, zOptionalText, zMoney } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { getCompanySettings, getPayrollSettings } from '../settings/settings.service';
import { findOrThrow, paginateQuery, rowsToDto, toDto } from '../resources/helpers';

export const payrollRouter = Router();
payrollRouter.use(requireAuth);

const editableStatuses = ['Draft', 'Rejected'];

const runSelection = () =>
  db('payroll_runs as r')
    .leftJoin('users as cb', 'cb.id', 'r.created_by')
    .leftJoin('users as sb', 'sb.id', 'r.submitted_by')
    .leftJoin('users as ab', 'ab.id', 'r.approved_by')
    .select(
      'r.*',
      'cb.full_name as created_by_name',
      'sb.full_name as submitted_by_name',
      'ab.full_name as approved_by_name',
    );

interface RunTotals {
  employees: number;
  gross: number;
  deductions: number;
  net: number;
  employerNssf: number;
}

async function totalsByRun(runIds: number[]): Promise<Map<number, RunTotals>> {
  const map = new Map<number, RunTotals>();
  if (!runIds.length) return map;
  const rows = (await db('payroll_records')
    .whereIn('run_id', runIds)
    .groupBy('run_id')
    .select('run_id')
    .count({ employees: 'id' })
    .sum({ gross: 'gross_pay', deductions: 'total_deductions', net: 'net_pay', employerNssf: 'employer_nssf' })) as unknown as Array<
    Record<string, string | number>
  >;
  for (const row of rows) {
    map.set(Number(row.run_id), {
      employees: Number(row.employees ?? 0),
      gross: round2(Number(row.gross ?? 0)),
      deductions: round2(Number(row.deductions ?? 0)),
      net: round2(Number(row.net ?? 0)),
      employerNssf: round2(Number(row.employerNssf ?? 0)),
    });
  }
  return map;
}

function presentRun(row: Record<string, unknown>, totals?: RunTotals) {
  const dto = toDto(row);
  return {
    ...dto,
    totals: totals ?? { employees: 0, gross: 0, deductions: 0, net: 0, employerNssf: 0 },
  };
}

const recordSelection = () =>
  db('payroll_records as pr')
    .join('employees as e', 'e.id', 'pr.employee_id')
    .leftJoin('services as s', 's.id', 'e.service_id')
    .select(
      'pr.*',
      'e.full_name as employee_name',
      'e.employee_no',
      'e.position',
      'e.service_id',
      's.name as service_name',
    );

const createRunSchema = z.object({
  period: zMonth,
  notes: zOptionalText(1000),
});

const updateRunSchema = z.object({
  period: zMonth.optional(),
  notes: zOptionalText(1000),
});

const recordInput = z.object({
  employeeId: z.coerce.number().int().positive(),
  basicSalary: zMoney,
  allowances: zMoney.default(0),
  otherDeductions: zMoney.default(0),
  notes: zOptionalText(500),
});

const recordUpdateSchema = z.object({
  basicSalary: zMoney.optional(),
  allowances: zMoney.optional(),
  otherDeductions: zMoney.optional(),
  notes: zOptionalText(500),
});

interface RecordAmounts {
  basicSalary: number;
  allowances: number;
  otherDeductions: number;
}

async function calculateAmounts(input: RecordAmounts, connection: Knex) {
  const settings = await getPayrollSettings(connection);
  const statutory = calculateStatutory({
    grossPay: input.basicSalary + input.allowances,
    nssfEmployeeRate: settings.nssfEmployeeRate,
    nssfEmployerRate: settings.nssfEmployerRate,
  });
  const totals = calculatePayrollTotals({
    basicSalary: input.basicSalary,
    allowances: input.allowances,
    paye: statutory.paye,
    employeeNssf: statutory.employeeNssf,
    otherDeductions: input.otherDeductions,
    employerNssf: statutory.employerNssf,
  });
  return {
    basic_salary: round2(input.basicSalary),
    allowances: round2(input.allowances),
    paye: statutory.paye,
    employee_nssf: statutory.employeeNssf,
    other_deductions: round2(input.otherDeductions),
    employer_nssf: statutory.employerNssf,
    gross_pay: totals.grossPay,
    total_deductions: totals.totalDeductions,
    net_pay: totals.netPay,
  };
}

async function lockedRun(runId: number, allowed: string[], action: string, connection: Knex.Transaction) {
  const run = await connection('payroll_runs').where({ id: runId }).forUpdate().first<Record<string, unknown> | undefined>();
  if (!run) throw notFound('Payroll run not found.');
  if (!allowed.includes(String(run.status))) {
    throw forbidden(`This payroll run is ${String(run.status).toLowerCase()} and cannot be ${action}.`);
  }
  return run;
}

payrollRouter.get(
  '/runs',
  requireManager,
  asyncHandler(async (req, res) => {
    const builder = runSelection();
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['r.period', 'r.notes', 'r.payment_reference'],
      filters: { status: 'r.status' },
      sortable: ['period', 'created_at', 'status'],
      defaultSort: [{ column: 'r.period', order: 'desc' }],
      countColumn: 'r.id',
    });
    const totals = await totalsByRun(rows.map((row) => Number((row as { id: number }).id)));
    res.json({
      data: rows.map((row) => presentRun(row as Record<string, unknown>, totals.get(Number((row as { id: number }).id)))),
      meta,
    });
  }),
);

payrollRouter.get(
  '/summary',
  requireManager,
  asyncHandler(async (_req, res) => {
    const runs = (await runSelection().orderBy('r.period', 'desc').limit(12)) as Record<string, unknown>[];
    const totals = await totalsByRun(runs.map((row) => Number(row.id)));
    const current = runs.find((row) => ['Draft', 'Pending Approval', 'Approved'].includes(String(row.status))) ?? runs[0];
    res.json({
      data: {
        current: current ? presentRun(current, totals.get(Number(current.id))) : null,
        recent: runs.map((row) => presentRun(row, totals.get(Number(row.id)))),
      },
    });
  }),
);

payrollRouter.get(
  '/runs/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await runSelection().where('r.id', id).first();
    if (!row) throw notFound('Payroll run not found.');
    const records = await recordSelection().where('pr.run_id', id).orderBy('e.full_name');
    const totals = (await totalsByRun([id])).get(id);
    res.json({ data: { ...presentRun(row as Record<string, unknown>, totals), records: rowsToDto(records) } });
  }),
);

payrollRouter.post(
  '/runs',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(createRunSchema, req.body);
    const existing = await db('payroll_runs').where({ period: body.period }).first();
    if (existing) throw conflict(`A payroll run for ${body.period} already exists.`);
    const [id] = await db('payroll_runs').insert({
      period: body.period,
      notes: body.notes || null,
      status: 'Draft',
      created_by: req.user!.id,
    });
    const row = await runSelection().where('r.id', Number(id)).first();
    await recordAudit({ action: 'payroll.run_created', entityType: 'payroll_run', entityId: Number(id), actor: req.user!, request: req, detail: { period: body.period } });
    res.status(201).json({ data: presentRun(row as Record<string, unknown>) });
  }),
);

payrollRouter.patch(
  '/runs/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(updateRunSchema, req.body);
    const run = await db.transaction(async (trx) => {
      const locked = await lockedRun(id, editableStatuses, 'edited', trx);
      if (body.period && body.period !== locked.period) {
        const duplicate = await trx('payroll_runs').where({ period: body.period }).whereNot({ id }).first();
        if (duplicate) throw conflict(`A payroll run for ${body.period} already exists.`);
      }
      await trx('payroll_runs').where({ id }).update({
        ...(body.period ? { period: body.period } : {}),
        ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        updated_at: new Date(),
      });
      return trx('payroll_runs').where({ id }).first();
    });
    await recordAudit({ action: 'payroll.run_updated', entityType: 'payroll_run', entityId: id, actor: req.user!, request: req, detail: body });
    res.json({ data: presentRun(run as Record<string, unknown>) });
  }),
);

payrollRouter.delete(
  '/runs/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const run = await findOrThrow<{ status: string }>('payroll_runs', id, 'Payroll run');
    if (!['Draft', 'Rejected', 'Cancelled'].includes(run.status)) {
      throw forbidden('Only draft, rejected or cancelled payroll runs can be deleted.');
    }
    await db('payroll_runs').where({ id }).del();
    await recordAudit({ action: 'payroll.run_deleted', entityType: 'payroll_run', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);

payrollRouter.post(
  '/runs/:id/generate',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const created = await db.transaction(async (trx) => {
      await lockedRun(id, editableStatuses, 'regenerated', trx);
      const employees = (await trx('employees')
        .whereIn('employment_status', ['Active', 'On Leave', 'Contract'])
        .whereNotNull('base_salary')
        .orderBy('full_name')) as unknown as Array<{ id: number; base_salary: string }>;
      if (!employees.length) throw conflict('There are no active employees with a base salary to process.');
      const existing = (await trx('payroll_records').where({ run_id: id }).pluck('employee_id')) as number[];
      const existingSet = new Set(existing.map(Number));
      const rows: Record<string, unknown>[] = [];
      for (const employee of employees) {
        if (existingSet.has(Number(employee.id))) continue;
        const amounts = await calculateAmounts({
          basicSalary: Number(employee.base_salary),
          allowances: 0,
          otherDeductions: 0,
        }, trx);
        rows.push({ run_id: id, employee_id: employee.id, ...amounts });
      }
      if (rows.length) await trx('payroll_records').insert(rows);
      return rows.length;
    });
    await recordAudit({ action: 'payroll.records_generated', entityType: 'payroll_run', entityId: id, actor: req.user!, request: req, detail: { created } });
    res.json({ data: { created } });
  }),
);

payrollRouter.post(
  '/runs/:id/records',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(recordInput, req.body);
    const record = await db.transaction(async (trx) => {
      await lockedRun(id, editableStatuses, 'edited', trx);
      const amounts = await calculateAmounts({
        basicSalary: body.basicSalary,
        allowances: body.allowances,
        otherDeductions: body.otherDeductions,
      }, trx);
      const employee = await trx('employees').where({ id: body.employeeId }).first();
      if (!employee) throw conflict('Employee not found.');
      const duplicate = await trx('payroll_records').where({ run_id: id, employee_id: body.employeeId }).first();
      if (duplicate) throw conflict('This employee already has a line in this payroll run.');
      const [recordId] = await trx('payroll_records').insert({
        run_id: id,
        employee_id: body.employeeId,
        ...amounts,
        notes: body.notes || null,
      });
      return trx('payroll_records').where({ id: Number(recordId) }).first();
    });
    await recordAudit({ action: 'payroll.record_added', entityType: 'payroll_record', entityId: Number((record as { id: number }).id), actor: req.user!, request: req, detail: { runId: id, employeeId: body.employeeId } });
    res.status(201).json({ data: toDto(record as Record<string, unknown>) });
  }),
);

payrollRouter.patch(
  '/runs/:id/records/:recordId',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const recordId = Number(req.params.recordId);
    const body = parseBody(recordUpdateSchema, req.body);
    const record = await db.transaction(async (trx) => {
      await lockedRun(id, editableStatuses, 'edited', trx);
      const existing = await trx('payroll_records').where({ id: recordId, run_id: id }).forUpdate().first();
      if (!existing) throw notFound('Payroll line not found.');
      const amounts = await calculateAmounts({
        basicSalary: body.basicSalary ?? Number(existing.basic_salary),
        allowances: body.allowances ?? Number(existing.allowances),
        otherDeductions: body.otherDeductions ?? Number(existing.other_deductions),
      }, trx);
      await trx('payroll_records').where({ id: recordId }).update({
        ...amounts,
        ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        updated_at: new Date(),
      });
      return trx('payroll_records').where({ id: recordId }).first();
    });
    await recordAudit({ action: 'payroll.record_updated', entityType: 'payroll_record', entityId: recordId, actor: req.user!, request: req, detail: { runId: id, ...body } });
    res.json({ data: toDto(record as Record<string, unknown>) });
  }),
);

payrollRouter.delete(
  '/runs/:id/records/:recordId',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const recordId = Number(req.params.recordId);
    await db.transaction(async (trx) => {
      await lockedRun(id, editableStatuses, 'edited', trx);
      const deleted = await trx('payroll_records').where({ id: recordId, run_id: id }).del();
      if (!deleted) throw notFound('Payroll line not found.');
    });
    await recordAudit({ action: 'payroll.record_removed', entityType: 'payroll_record', entityId: recordId, actor: req.user!, request: req, detail: { runId: id } });
    res.status(204).end();
  }),
);

payrollRouter.post(
  '/runs/:id/calculate',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const updated = await db.transaction(async (trx) => {
      await lockedRun(id, editableStatuses, 'recalculated', trx);
      const records = await trx('payroll_records').where({ run_id: id });
      for (const record of records) {
        const amounts = await calculateAmounts({
          basicSalary: Number(record.basic_salary),
          allowances: Number(record.allowances),
          otherDeductions: Number(record.other_deductions),
        }, trx);
        await trx('payroll_records').where({ id: record.id }).update({ ...amounts, updated_at: new Date() });
      }
      return records.length;
    });
    await recordAudit({ action: 'payroll.recalculated', entityType: 'payroll_run', entityId: id, actor: req.user!, request: req, detail: { records: updated } });
    res.json({ data: { updated } });
  }),
);

payrollRouter.post(
  '/runs/:id/submit',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await db.transaction(async (trx) => {
      await lockedRun(id, editableStatuses, 'submitted', trx);
      const [count] = (await trx('payroll_records').where({ run_id: id }).count({ count: 'id' })) as unknown as [{ count: string }];
      if (!Number(count.count)) throw conflict('Add at least one employee line before submitting the payroll run.');
      await trx('payroll_runs').where({ id }).update({
        status: 'Pending Approval',
        submitted_by: req.user!.id,
        submitted_at: new Date(),
        approval_note: null,
        approved_by: null,
        approved_at: null,
        updated_at: new Date(),
      });
    });
    await recordAudit({ action: 'payroll.submitted', entityType: 'payroll_run', entityId: id, actor: req.user!, request: req });
    res.json({ data: presentRun((await runSelection().where('r.id', id).first()) as Record<string, unknown>) });
  }),
);

payrollRouter.post(
  '/runs/:id/decision',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(
      z.object({ decision: z.enum(['Approved', 'Rejected']), note: z.string().trim().max(1000).optional().default('') }),
      req.body,
    );
    if (body.decision === 'Rejected' && !body.note) throw conflict('A reason is required when rejecting a payroll run.');
    await db.transaction(async (trx) => {
      const run = await lockedRun(id, ['Pending Approval'], 'decided', trx);
      if (Number(run.created_by) === req.user!.id || Number(run.submitted_by) === req.user!.id) {
        throw forbidden('A different administrator must approve or reject this payroll run.');
      }
      await trx('payroll_runs').where({ id }).update({
        status: body.decision,
        approved_by: req.user!.id,
        approved_at: new Date(),
        approval_note: body.note || null,
        updated_at: new Date(),
      });
    });
    await recordAudit({ action: `payroll.${body.decision.toLowerCase()}`, entityType: 'payroll_run', entityId: id, actor: req.user!, request: req, detail: { note: body.note } });
    res.json({ data: presentRun((await runSelection().where('r.id', id).first()) as Record<string, unknown>) });
  }),
);

payrollRouter.post(
  '/runs/:id/pay',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(
      z.object({
        paymentDate: zDate,
        paymentReference: zOptionalText(80),
      }),
      req.body,
    );
    await db.transaction(async (trx) => {
      await lockedRun(id, ['Approved'], 'paid', trx);
      await trx('payroll_runs').where({ id }).update({
        status: 'Paid',
        payment_date: body.paymentDate,
        payment_reference: body.paymentReference || null,
        updated_at: new Date(),
      });
    });
    await recordAudit({ action: 'payroll.paid', entityType: 'payroll_run', entityId: id, actor: req.user!, request: req, detail: body });
    res.json({ data: presentRun((await runSelection().where('r.id', id).first()) as Record<string, unknown>) });
  }),
);

payrollRouter.post(
  '/runs/:id/cancel',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ note: zOptionalText(1000) }), req.body);
    await db.transaction(async (trx) => {
      await lockedRun(id, ['Draft', 'Pending Approval', 'Rejected'], 'cancelled', trx);
      await trx('payroll_runs').where({ id }).update({
        status: 'Cancelled',
        approval_note: body.note || null,
        updated_at: new Date(),
      });
    });
    await recordAudit({ action: 'payroll.cancelled', entityType: 'payroll_run', entityId: id, actor: req.user!, request: req, detail: body });
    res.json({ data: presentRun((await runSelection().where('r.id', id).first()) as Record<string, unknown>) });
  }),
);

payrollRouter.get(
  '/runs/:id/payslips/:recordId',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const recordId = Number(req.params.recordId);
    const run = await db('payroll_runs').where({ id }).first();
    if (!run) throw notFound('Payroll run not found.');
    const record = await recordSelection().where('pr.id', recordId).where('pr.run_id', id).first();
    if (!record) throw notFound('Payroll line not found.');
    const employee = await db('employees').where({ id: (record as { employee_id: number }).employee_id }).first();
    const company = await getCompanySettings();
    res.json({
      data: {
        company,
        run: toDto(run as Record<string, unknown>),
        employee: toDto(employee as Record<string, unknown>),
        record: toDto(record as Record<string, unknown>),
      },
    });
  }),
);

export const taxSettingsRouter = Router();
taxSettingsRouter.use(requireAuth);

const taxSchema = z.object({
  taxName: z.string().trim().min(2).max(120),
  taxType: z.enum(['PAYE', 'NSSF', 'VAT', 'Withholding', 'Other']),
  ratePercent: z.coerce.number().min(0).max(100),
  effectiveFrom: zDate,
  effectiveTo: zOptionalDate,
  active: z.boolean().default(true),
  notes: zOptionalText(1000),
});

taxSettingsRouter.get(
  '/',
  requireManager,
  asyncHandler(async (_req, res) => {
    const rows = await db('tax_settings').orderBy([{ column: 'tax_type' }, { column: 'effective_from', order: 'desc' }]);
    res.json({ data: rowsToDto(rows as Record<string, unknown>[]) });
  }),
);

taxSettingsRouter.post(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parseBody(taxSchema, req.body);
    const [id] = await db('tax_settings').insert({
      tax_name: body.taxName,
      tax_type: body.taxType,
      rate_percent: body.ratePercent,
      effective_from: body.effectiveFrom,
      effective_to: body.effectiveTo ?? null,
      active: body.active ? 1 : 0,
      notes: body.notes || null,
      created_by: req.user!.id,
    });
    const row = await db('tax_settings').where({ id: Number(id) }).first();
    await recordAudit({ action: 'tax.created', entityType: 'tax_setting', entityId: Number(id), actor: req.user!, request: req, detail: body });
    res.status(201).json({ data: toDto(row as Record<string, unknown>) });
  }),
);

taxSettingsRouter.patch(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('tax_settings', id, 'Tax setting');
    const body = parseBody(taxSchema.partial(), req.body);
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(body)) {
      if (value === undefined) continue;
      updates[key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)] =
        typeof value === 'boolean' ? (value ? 1 : 0) : value;
    }
    if (Object.keys(updates).length) await db('tax_settings').where({ id }).update({ ...updates, updated_at: new Date() });
    const row = await db('tax_settings').where({ id }).first();
    await recordAudit({ action: 'tax.updated', entityType: 'tax_setting', entityId: id, actor: req.user!, request: req, detail: body });
    res.json({ data: toDto(row as Record<string, unknown>) });
  }),
);

taxSettingsRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('tax_settings', id, 'Tax setting');
    await db('tax_settings').where({ id }).del();
    await recordAudit({ action: 'tax.deleted', entityType: 'tax_setting', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);
