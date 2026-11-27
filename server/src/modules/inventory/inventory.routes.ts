import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { conflict, notFound } from '../../lib/errors';
import { parseBody, zOptionalMoney, zOptionalText } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { findOrThrow, nextCode, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const inventoryRouter = Router();
inventoryRouter.use(requireAuth);

const baseSchema = {
  name: z.string().trim().min(2).max(190),
  category: zOptionalText(80),
  assetCode: zOptionalText(60),
  quantity: z.coerce.number().int().min(0).max(1_000_000).default(1),
  unitCost: zOptionalMoney,
  assetCondition: z.enum(['New', 'Good', 'Fair', 'Needs repair', 'Damaged']).default('Good'),
  location: zOptionalText(190),
  status: z.enum(['Available', 'In Use', 'Reserved', 'Under Repair', 'Retired']).default('Available'),
  notes: zOptionalText(4000),
};

const createSchema = z.object(baseSchema);
const updateSchema = z.object({
  name: baseSchema.name.optional(),
  category: baseSchema.category,
  assetCode: baseSchema.assetCode,
  quantity: baseSchema.quantity.optional(),
  unitCost: baseSchema.unitCost,
  assetCondition: baseSchema.assetCondition.optional(),
  location: baseSchema.location,
  status: baseSchema.status.optional(),
  notes: baseSchema.notes,
});

inventoryRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const builder = db('inventory_items as i')
      .select('i.*')
      .select(
        db.raw(
          `(SELECT COALESCE(SUM(h.quantity), 0) FROM equipment_hires h
            WHERE h.asset_id = i.id AND h.status IN ('Reserved','Issued')) AS units_on_hire`,
        ),
      );
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['i.name', 'i.category', 'i.asset_code', 'i.location'],
      filters: { status: 'i.status', category: 'i.category', assetCondition: 'i.asset_condition' },
      sortable: ['name', 'created_at', 'quantity'],
      defaultSort: [{ column: 'i.name', order: 'asc' }],
      countColumn: 'i.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

inventoryRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await findOrThrow('inventory_items', Number(req.params.id), 'Asset');
    res.json({ data: toDto(row) });
  }),
);

inventoryRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    const assetCode = body.assetCode || (await nextCode('AST', 'inventory_items', 'asset_code', false));
    const [id] = await db('inventory_items').insert({ ...toDb(body), asset_code: assetCode, created_by: req.user!.id });
    const row = await findOrThrow('inventory_items', Number(id), 'Asset');
    await recordAudit({ action: 'inventory.created', entityType: 'inventory', entityId: Number(id), actor: req.user!, request: req, detail: { name: body.name } });
    res.status(201).json({ data: toDto(row) });
  }),
);

inventoryRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('inventory_items', id, 'Asset');
    const body = parseBody(updateSchema, req.body);
    await db.transaction(async (trx) => {
      const asset = await trx('inventory_items').where({ id }).forUpdate().first();
      if (!asset) throw notFound('Asset not found.');
      if (body.quantity !== undefined) {
        const hire = await trx('equipment_hires')
          .where({ asset_id: id })
          .whereIn('status', ['Reserved', 'Issued'])
          .sum({ booked: 'quantity' })
          .first();
        const booked = Number((hire as { booked?: string | null } | undefined)?.booked ?? 0);
        if (booked > body.quantity) {
          throw conflict(`This asset has ${booked} units on active hire. Reduce the active hires before lowering the quantity.`);
        }
      }
      if (Object.keys(body).length) await trx('inventory_items').where({ id }).update({ ...toDb(body), updated_at: new Date() });
    });
    const row = await findOrThrow('inventory_items', id, 'Asset');
    await recordAudit({ action: 'inventory.updated', entityType: 'inventory', entityId: id, actor: req.user!, request: req, detail: { name: existing.name } });
    res.json({ data: toDto(row) });
  }),
);

inventoryRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const asset = await db.transaction(async (trx) => {
      const locked = await trx('inventory_items').where({ id }).forUpdate().first<{ name: string } | undefined>();
      if (!locked) throw notFound('Asset not found.');
      const [active] = await trx('equipment_hires')
        .where({ asset_id: id })
        .whereNotIn('status', ['Returned', 'Cancelled'])
        .count<[{ count: string }]>('id as count');
      if (Number(active.count) > 0) throw conflict('This equipment has an active hire. Complete or cancel the hire first.');
      await trx('inventory_items').where({ id }).del();
      return locked;
    });
    await recordAudit({ action: 'inventory.deleted', entityType: 'inventory', entityId: id, actor: req.user!, request: req, detail: { name: asset.name } });
    res.status(204).end();
  }),
);
