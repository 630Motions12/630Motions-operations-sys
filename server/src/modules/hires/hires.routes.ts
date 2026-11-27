import { Router } from 'express';
import type { Knex } from 'knex';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { round2 } from '../../lib/http';
import { parseBody, zDate, zMoney, zOptionalDate, zOptionalText } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { assertReferenced, findOrThrow, nextCode, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const hiresRouter = Router();
hiresRouter.use(requireAuth);

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const hireStatus = z.enum(['Reserved', 'Issued', 'Returned', 'Cancelled']);

const createSchema = z.object({
  hireNumber: zOptionalText(30),
  assetId: z.coerce.number().int().positive(),
  clientId: zOptionalId,
  clientName: z.string().trim().min(2).max(190),
  projectId: zOptionalId,
  quantity: z.coerce.number().int().positive().max(10_000),
  startDate: zDate,
  endDate: zDate,
  dailyRate: zMoney,
  status: hireStatus.default('Reserved'),
  issuedAt: zOptionalDate,
  returnedAt: zOptionalDate,
  notes: zOptionalText(4000),
});

const updateSchema = createSchema.partial();

const hireSelection = () =>
  db('equipment_hires as h')
    .leftJoin('inventory_items as a', 'a.id', 'h.asset_id')
    .leftJoin('clients as c', 'c.id', 'h.client_id')
    .select('h.*', 'a.name as asset_name', 'a.asset_code as asset_code', 'c.name as linked_client_name');

const inclusiveDays = (start: string, end: string): number => {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Math.floor(ms / 86_400_000) + 1;
};

interface HireBookingRow {
  start_date: string;
  end_date: string;
  quantity: number;
}

const dateDay = (date: string): number => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

async function bookedUnits(assetId: number, start: string, end: string, excludeId?: number, connection: Knex = db): Promise<number> {
  const query = connection('equipment_hires')
    .where({ asset_id: assetId })
    .whereNotIn('status', ['Returned', 'Cancelled'])
    .where('start_date', '<=', end)
    .andWhere('end_date', '>=', start)
    .select('start_date', 'end_date', 'quantity');
  if (excludeId) query.whereNot({ id: excludeId });
  const hires = (await query) as HireBookingRow[];

  const startDay = dateDay(start);
  const endDay = dateDay(end);
  const events: { day: number; delta: number }[] = [];
  for (const hire of hires) {
    const firstDay = Math.max(startDay, dateDay(String(hire.start_date)));
    const lastDay = Math.min(endDay, dateDay(String(hire.end_date)));
    const units = Number(hire.quantity);
    events.push({ day: firstDay, delta: units });
    if (lastDay < endDay) events.push({ day: lastDay + 1, delta: -units });
  }
  events.sort((left, right) => left.day - right.day);

  let current = 0;
  let peak = 0;
  for (let index = 0; index < events.length; ) {
    const day = events[index]!.day;
    let delta = 0;
    while (index < events.length && events[index]!.day === day) {
      delta += events[index]!.delta;
      index += 1;
    }
    current += delta;
    peak = Math.max(peak, current);
  }
  return peak;
}

async function assertDates(start: string, end: string): Promise<void> {
  if (end < start) throw badRequest('The hire end date cannot be before the start date.');
}

async function assertCapacity(
  assetId: number,
  quantity: number,
  start: string,
  end: string,
  excludeId: number | undefined,
  connection: Knex.Transaction,
): Promise<void> {
  const asset = await connection('inventory_items').where({ id: assetId }).forUpdate().first<{ quantity: number; status: string; name: string } | undefined>();
  if (!asset) throw badRequest('Select a valid equipment asset.');
  if (asset.status === 'Retired' || asset.status === 'Under Repair') {
    throw conflict(`${asset.name} is marked ${asset.status} and cannot be hired.`);
  }
  const booked = await bookedUnits(assetId, start, end, excludeId, connection);
  const available = Number(asset.quantity) - booked;
  if (quantity > available) {
    throw conflict(`${asset.name} has only ${Math.max(0, available)} unit(s) available for these dates.`);
  }
}

const totalFor = (quantity: number, dailyRate: number, start: string, end: string): number =>
  round2(inclusiveDays(start, end) * quantity * dailyRate);

hiresRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = hireSelection();
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['h.hire_number', 'h.client_name', 'a.name'],
      filters: { status: 'h.status', assetId: 'h.asset_id', clientId: 'h.client_id', projectId: 'h.project_id' },
      dateRange: { column: 'h.start_date' },
      sortable: ['start_date', 'end_date', 'created_at', 'hire_number'],
      defaultSort: [{ column: 'h.start_date', order: 'desc' }],
      countColumn: 'h.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

hiresRouter.get(
  '/availability',
  asyncHandler(async (req, res) => {
    const assetId = Number(req.query.assetId);
    if (!assetId) throw badRequest('assetId is required.');
    const start = String(req.query.startDate ?? new Date().toISOString().slice(0, 10));
    const end = String(req.query.endDate ?? start);
    await assertDates(start, end);
    const asset = await findOrThrow<{ quantity: number; name: string }>('inventory_items', assetId, 'Asset');
    const booked = await bookedUnits(assetId, start, end, req.query.excludeId ? Number(req.query.excludeId) : undefined);
    res.json({ data: { assetId, name: asset.name, quantity: Number(asset.quantity), booked, available: Number(asset.quantity) - booked } });
  }),
);

hiresRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await hireSelection().where('h.id', Number(req.params.id)).first();
    if (!row) throw notFound('Hire contract not found.');
    res.json({ data: toDto(row) });
  }),
);

hiresRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    await assertDates(body.startDate, body.endDate);
    await assertReferenced('clients', body.clientId, 'Client');
    await assertReferenced('projects', body.projectId, 'Project');

    let clientName = body.clientName;
    if (body.clientId) {
      const client = await db('clients').where({ id: body.clientId }).first<{ name: string }>();
      if (client) clientName = client.name;
    }

    const hireNumber = body.hireNumber || (await nextCode('HIR', 'equipment_hires', 'hire_number', true));
    const issuedAt = body.status === 'Issued' ? body.issuedAt ?? body.startDate : body.issuedAt ?? null;
    const id = await db.transaction(async (trx) => {
      await assertCapacity(body.assetId, body.quantity, body.startDate, body.endDate, undefined, trx);
      const [inserted] = await trx('equipment_hires').insert({
        ...toDb(body),
        client_name: clientName,
        hire_number: hireNumber,
        total_amount: totalFor(body.quantity, body.dailyRate, body.startDate, body.endDate),
        issued_at: issuedAt,
        created_by: req.user!.id,
      });
      return Number(inserted);
    });
    const row = await hireSelection().where('h.id', Number(id)).first();
    await recordAudit({ action: 'hire.created', entityType: 'hire', entityId: Number(id), actor: req.user!, request: req, detail: { hireNumber } });
    res.status(201).json({ data: toDto(row!) });
  }),
);

hiresRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(updateSchema, req.body);
    await assertReferenced('clients', body.clientId, 'Client');
    await assertReferenced('projects', body.projectId, 'Project');

    await db.transaction(async (trx) => {
      const existing = await trx('equipment_hires').where({ id }).forUpdate().first<Record<string, unknown> | undefined>();
      if (!existing) throw notFound('Hire contract not found.');
      if (['Returned', 'Cancelled'].includes(String(existing.status))) {
        throw forbidden('Returned or cancelled hire contracts are locked.');
      }
      const start = body.startDate ?? String(existing.start_date);
      const end = body.endDate ?? String(existing.end_date);
      await assertDates(start, end);
      const assetId = body.assetId ?? Number(existing.asset_id);
      const quantity = body.quantity ?? Number(existing.quantity);
      await assertCapacity(assetId, quantity, start, end, id, trx);

      const dailyRate = body.dailyRate ?? Number(existing.daily_rate);
      const updates: Record<string, unknown> = {
        ...toDb(body),
        total_amount: totalFor(quantity, dailyRate, start, end),
        updated_at: new Date(),
      };
      if (body.clientId) {
        const client = await trx('clients').where({ id: body.clientId }).first<{ name: string }>();
        if (client) updates.client_name = client.name;
      }
      if (body.status === 'Issued' && !existing.issued_at) updates.issued_at = body.issuedAt ?? new Date().toISOString().slice(0, 10);
      if (body.status === 'Returned') updates.returned_at = body.returnedAt ?? new Date().toISOString().slice(0, 10);
      await trx('equipment_hires').where({ id }).update(updates);
    });

    const row = await hireSelection().where('h.id', id).first();
    await recordAudit({ action: 'hire.updated', entityType: 'hire', entityId: id, actor: req.user!, request: req, detail: body });
    res.json({ data: toDto(row!) });
  }),
);

hiresRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const hire = await findOrThrow<{ hire_number: string; status: string }>('equipment_hires', id, 'Hire contract');
    if (hire.status === 'Issued') throw conflict('Equipment is currently issued. Mark it returned or cancelled before deleting.');
    await db('equipment_hires').where({ id }).del();
    await recordAudit({ action: 'hire.deleted', entityType: 'hire', entityId: id, actor: req.user!, request: req, detail: { hireNumber: hire.hire_number } });
    res.status(204).end();
  }),
);
