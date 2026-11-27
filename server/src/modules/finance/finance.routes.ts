import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { recordAudit } from '../../lib/audit';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { round2 } from '../../lib/http';
import { parseBody, zDate, zMoney, zOptionalDate, zOptionalText } from '../../lib/validation';
import { requireAdmin, requireAuth, requireManager } from '../../middleware/auth.middleware';
import { assertReferenced, findOrThrow, paginateQuery, rowsToDto, toDb, toDto } from '../resources/helpers';

export const financeRouter = Router();
financeRouter.use(requireAuth);

const overheadCategories = ['Rent', 'Water', 'Electricity', 'Transport', 'Staff food', 'Allowance', 'Salary', 'Internet'];

const overheadAliases: Record<string, string> = {
  rent: 'Rent',
  'house rent': 'Rent',
  'office rent': 'Rent',
  water: 'Water',
  'water bill': 'Water',
  nwsc: 'Water',
  electricity: 'Electricity',
  'electricity bill': 'Electricity',
  power: 'Electricity',
  umeme: 'Electricity',
  transport: 'Transport',
  fuel: 'Transport',
  travel: 'Transport',
  'staff food': 'Staff food',
  food: 'Staff food',
  meals: 'Staff food',
  lunch: 'Staff food',
  allowance: 'Allowance',
  allowances: 'Allowance',
  'staff allowance': 'Allowance',
  salary: 'Salary',
  salaries: 'Salary',
  wages: 'Salary',
  payroll: 'Salary',
  internet: 'Internet',
  wifi: 'Internet',
  'internet and airtime': 'Internet',
};

function overheadGroup(category: unknown): string | null {
  if (category === null || category === undefined) return null;
  const key = String(category)
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return overheadAliases[key] ?? null;
}

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const paymentStatus = z.enum(['Pending', 'Part-paid', 'Paid', 'Overdue', 'Void']);

const createSchema = z.object({
  txnType: z.enum(['Income', 'Expense']),
  reference: zOptionalText(60),
  description: z.string().trim().min(2).max(255),
  category: zOptionalText(80),
  amount: zMoney.refine((value) => value > 0, 'Amount must be greater than zero.'),
  txnDate: zDate,
  dueDate: zOptionalDate,
  status: paymentStatus.default('Pending'),
  counterparty: zOptionalText(190),
  projectId: zOptionalId,
  clientId: zOptionalId,
});

const updateSchema = createSchema.partial();

const decisionSchema = z.object({
  decision: z.enum(['Approved', 'Rejected']),
  note: z.string().trim().max(1000).optional().default(''),
});

const financeSelection = () =>
  db('finance_transactions as f')
    .leftJoin('projects as p', 'p.id', 'f.project_id')
    .leftJoin('clients as c', 'c.id', 'f.client_id')
    .leftJoin('users as ap', 'ap.id', 'f.approved_by')
    .leftJoin('users as cb', 'cb.id', 'f.created_by')
    .select(
      'f.*',
      'p.name as project_name',
      'c.name as client_name',
      'ap.full_name as approved_by_name',
      'cb.full_name as created_by_name',
    );

financeRouter.get(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const builder = financeSelection();
    const { rows, meta } = await paginateQuery(builder, req, {
      searchColumns: ['f.description', 'f.reference', 'f.counterparty', 'f.category'],
      filters: {
        txnType: 'f.txn_type',
        status: 'f.status',
        approvalStatus: 'f.approval_status',
        projectId: 'f.project_id',
        clientId: 'f.client_id',
        category: 'f.category',
      },
      dateRange: { column: 'f.txn_date' },
      sortable: ['txn_date', 'amount', 'created_at', 'status'],
      defaultSort: [{ column: 'f.txn_date', order: 'desc' }],
      countColumn: 'f.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

financeRouter.get(
  '/summary',
  requireManager,
  asyncHandler(async (req, res) => {
    const from = req.query.from ? String(req.query.from) : null;
    const to = req.query.to ? String(req.query.to) : null;
    const builder = db('finance_transactions')
      .where({ approval_status: 'Approved' })
      .whereNot({ status: 'Void' })
      .select('txn_type')
      .sum({ total: 'amount' })
      .groupBy('txn_type');
    if (from) builder.where('txn_date', '>=', from);
    if (to) builder.where('txn_date', '<=', to);
    const rows = (await builder) as unknown as Array<{ txn_type: string; total: string }>;
    const income = Number(rows.find((row) => row.txn_type === 'Income')?.total ?? 0);
    const expenses = Number(rows.find((row) => row.txn_type === 'Expense')?.total ?? 0);
    res.json({ data: { income, expenses, net: income - expenses } });
  }),
);

financeRouter.get(
  '/overheads',
  requireManager,
  asyncHandler(async (req, res) => {
    const monthParam = String(req.query.month ?? '');
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : new Date().toISOString().slice(0, 7);
    const [year, monthNumber] = month.split('-').map(Number);
    const from = `${month}-01`;
    const to = new Date(Date.UTC(year!, monthNumber!, 0)).toISOString().slice(0, 10);

    const base = () =>
      db('finance_transactions')
        .where({ approval_status: 'Approved' })
        .whereNot({ status: 'Void' })
        .whereBetween('txn_date', [from, to]);

    const [totals, expenseRows, dailyRows] = await Promise.all([
      base().select('txn_type').sum({ total: 'amount' }).groupBy('txn_type'),
      base()
        .where({ txn_type: 'Expense' })
        .select(db.raw("COALESCE(NULLIF(TRIM(category), ''), 'Uncategorised') as category"))
        .sum({ total: 'amount' })
        .groupByRaw("COALESCE(NULLIF(TRIM(category), ''), 'Uncategorised')"),
      base()
        .where({ txn_type: 'Expense' })
        .select(db.raw("DATE_FORMAT(txn_date, '%Y-%m-%d') as day"))
        .sum({ total: 'amount' })
        .groupByRaw("DATE_FORMAT(txn_date, '%Y-%m-%d')")
        .orderBy('day'),
    ]);

    const totalOf = (type: string): number =>
      Number((totals as { txn_type: string; total: string }[]).find((row) => row.txn_type === type)?.total ?? 0);

    const buckets = new Map<string, number>(overheadCategories.map((category) => [category, 0]));
    let otherExpenses = 0;
    for (const row of expenseRows as { category: string; total: string }[]) {
      const group = overheadGroup(row.category);
      if (group) buckets.set(group, (buckets.get(group) ?? 0) + Number(row.total));
      else otherExpenses += Number(row.total);
    }

    const income = totalOf('Income');
    const expenses = totalOf('Expense');
    const overheadTotal = [...buckets.values()].reduce((sum, value) => sum + value, 0);

    res.json({
      data: {
        month,
        from,
        to,
        income: round2(income),
        expenses: round2(expenses),
        net: round2(income - expenses),
        overheadTotal: round2(overheadTotal),
        otherExpenses: round2(otherExpenses),
        categories: [...buckets].map(([category, total]) => ({ category, total: round2(total) })),
        daily: (dailyRows as { day: string; total: string }[]).map((row) => ({
          date: row.day,
          total: round2(Number(row.total)),
        })),
      },
    });
  }),
);

financeRouter.get(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const row = await financeSelection().where('f.id', Number(req.params.id)).first();
    if (!row) throw notFound('Transaction not found.');
    res.json({ data: toDto(row) });
  }),
);

financeRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(createSchema, req.body);
    await assertReferenced('projects', body.projectId, 'Project');
    await assertReferenced('clients', body.clientId, 'Client');
    const [id] = await db('finance_transactions').insert({
      ...toDb(body),
      approval_status: 'Pending',
      created_by: req.user!.id,
    });
    const row = await financeSelection().where('f.id', Number(id)).first();
    await recordAudit({
      action: 'finance.created',
      entityType: 'finance',
      entityId: Number(id),
      actor: req.user!,
      request: req,
      detail: { type: body.txnType, amount: body.amount, description: body.description },
    });
    res.status(201).json({ data: toDto(row!) });
  }),
);

financeRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('finance_transactions', id, 'Transaction');
    const body = parseBody(updateSchema, req.body);
    await assertReferenced('projects', body.projectId, 'Project');
    await assertReferenced('clients', body.clientId, 'Client');
    await db.transaction(async (trx) => {
      const existing = await trx('finance_transactions').where({ id }).forUpdate().first<Record<string, unknown> | undefined>();
      if (!existing) throw notFound('Transaction not found.');
      if (existing.approval_status === 'Approved') {
        throw forbidden('Approved transactions are locked. Record a correcting transaction instead.');
      }
      if (existing.status === 'Void') throw forbidden('Void transactions cannot be edited.');
      await trx('finance_transactions')
        .where({ id })
        .update({
          ...toDb(body),
          approval_status: 'Pending',
          approved_by: null,
          approved_at: null,
          approval_note: null,
          updated_at: new Date(),
        });
    });
    const row = await financeSelection().where('f.id', id).first();
    await recordAudit({ action: 'finance.updated', entityType: 'finance', entityId: id, actor: req.user!, request: req, detail: body });
    res.json({ data: toDto(row!) });
  }),
);

financeRouter.post(
  '/:id/decision',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(decisionSchema, req.body);
    if (body.decision === 'Rejected' && !body.note) throw conflict('A reason is required when rejecting a transaction.');

    const updated = await db.transaction(async (trx) => {
      const record = await trx('finance_transactions').where({ id }).forUpdate().first<Record<string, unknown> | undefined>();
      if (!record) throw conflict('Transaction not found.');
      if (record.approval_status !== 'Pending') throw conflict('This transaction has already been decided.');
      if (Number(record.created_by) === req.user!.id) throw forbidden('A different administrator must approve or reject this transaction.');
      await trx('finance_transactions').where({ id }).update({
        approval_status: body.decision,
        approved_by: req.user!.id,
        approved_at: new Date(),
        approval_note: body.note || null,
        updated_at: new Date(),
      });
      return trx('finance_transactions').where({ id }).first();
    });

    await recordAudit({
      action: `finance.${body.decision.toLowerCase()}`,
      entityType: 'finance',
      entityId: id,
      actor: req.user!,
      request: req,
      detail: { note: body.note },
    });
    res.json({ data: toDto(updated as Record<string, unknown>) });
  }),
);

financeRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('finance_transactions', id, 'Transaction');
    if (existing.approval_status === 'Approved') {
      throw forbidden('Approved transactions cannot be deleted. Record a correcting transaction instead.');
    }
    await db('finance_transactions').where({ id }).del();
    await recordAudit({ action: 'finance.deleted', entityType: 'finance', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);
