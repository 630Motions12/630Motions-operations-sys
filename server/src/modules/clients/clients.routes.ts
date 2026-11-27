import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { conflict } from '../../lib/errors';
import { zEmail, zOptionalText, parseBody } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { findOrThrow, nextCode, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const clientsRouter = Router();
clientsRouter.use(requireAuth);

const baseSchema = {
  name: z.string().trim().min(2, 'Enter the client or organisation name.').max(190),
  contactName: zOptionalText(150),
  email: zEmail,
  phone: zOptionalText(50),
  address: zOptionalText(255),
  notes: zOptionalText(4000),
  status: z.enum(['Active', 'Inactive']).default('Active'),
  clientCode: zOptionalText(30),
};

const createSchema = z.object(baseSchema);
const updateSchema = z.object({
  name: baseSchema.name.optional(),
  contactName: baseSchema.contactName,
  email: baseSchema.email,
  phone: baseSchema.phone,
  address: baseSchema.address,
  notes: baseSchema.notes,
  status: baseSchema.status.optional(),
  clientCode: baseSchema.clientCode,
});

clientsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = db('clients as c').select('c.*');
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['c.name', 'c.contact_name', 'c.email', 'c.phone'],
      filters: { status: 'c.status' },
      sortable: ['name', 'created_at', 'status'],
      defaultSort: [{ column: 'c.name', order: 'asc' }],
      countColumn: 'c.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

clientsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await findOrThrow('clients', Number(req.params.id), 'Client');
    res.json({ data: toDto(row) });
  }),
);

clientsRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    const clientCode = body.clientCode || (await nextCode('CLI', 'clients', 'client_code', false));
    const [id] = await db('clients').insert({
      ...toDb(body),
      client_code: clientCode,
      created_by: req.user!.id,
    });
    const row = await findOrThrow('clients', Number(id), 'Client');
    await recordAudit({ action: 'client.created', entityType: 'client', entityId: Number(id), actor: req.user!, request: req, detail: { name: body.name } });
    res.status(201).json({ data: toDto(row) });
  }),
);

clientsRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('clients', id, 'Client');
    const body = parseBody(updateSchema, req.body);
    if (Object.keys(body).length) await db('clients').where({ id }).update({ ...toDb(body), updated_at: new Date() });
    const row = await findOrThrow('clients', id, 'Client');
    await recordAudit({ action: 'client.updated', entityType: 'client', entityId: id, actor: req.user!, request: req });
    res.json({ data: toDto(row) });
  }),
);

clientsRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const client = await findOrThrow<{ name: string }>('clients', id, 'Client');
    const [projects] = await db('projects').where({ client_id: id }).count<[{ count: string }]>('id as count');
    const [quotations] = await db('quotations').where({ client_id: id }).count<[{ count: string }]>('id as count');
    const [invoices] = await db('invoices').where({ client_id: id }).count<[{ count: string }]>('id as count');
    const [hires] = await db('equipment_hires').where({ client_id: id }).count<[{ count: string }]>('id as count');
    if (Number(projects.count) + Number(quotations.count) + Number(invoices.count) + Number(hires.count) > 0) {
      throw conflict('This client has projects, commercial documents or hire contracts. Set the client to Inactive instead.');
    }
    await db('clients').where({ id }).del();
    await recordAudit({ action: 'client.deleted', entityType: 'client', entityId: id, actor: req.user!, request: req, detail: { name: client.name } });
    res.status(204).end();
  }),
);
