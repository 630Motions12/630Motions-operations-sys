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

const zOptionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const today = (): string => new Date().toISOString().slice(0, 10);
const addDays = (date: string, days: number): string => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

async function clientNameFor(clientId?: number, fallback?: string | null): Promise<string> {
  if (clientId) {
    const client = await db('clients').where({ id: clientId }).first<{ name: string }>();
    if (client) return client.name;
  }
  if (!fallback) throw badRequest('Enter the client name or select a client.');
  return fallback;
}

/* ------------------------------ Quotations ------------------------------ */

export const quotationsRouter = Router();
quotationsRouter.use(requireAuth, requireManager);

const quotationSchema = z.object({
  quoteNumber: zOptionalText(30),
  clientId: zOptionalId,
  clientName: zOptionalText(190),
  projectId: zOptionalId,
  issueDate: zDate,
  validUntil: zOptionalDate,
  description: z.string().trim().min(2).max(4000),
  amount: zMoney.refine((value) => value > 0, 'Amount must be greater than zero.'),
  status: z.enum(['Draft', 'Sent', 'Accepted', 'Rejected', 'Expired']).default('Draft'),
  notes: zOptionalText(4000),
});

const quotationUpdate = quotationSchema.partial().omit({ status: true }).extend({
  status: z.enum(['Draft', 'Sent', 'Accepted', 'Rejected', 'Expired']).optional(),
});

const quotationSelection = () =>
  db('quotations as q')
    .leftJoin('clients as c', 'c.id', 'q.client_id')
    .leftJoin('projects as p', 'p.id', 'q.project_id')
    .select('q.*', 'c.name as linked_client_name', 'p.name as project_name');

quotationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows, meta } = await paginateQuery(quotationSelection(), req, {
      searchColumns: ['q.quote_number', 'q.client_name', 'q.description'],
      filters: { status: 'q.status', clientId: 'q.client_id', projectId: 'q.project_id' },
      dateRange: { column: 'q.issue_date' },
      sortable: ['issue_date', 'amount', 'created_at', 'quote_number'],
      defaultSort: [{ column: 'q.issue_date', order: 'desc' }],
      countColumn: 'q.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

quotationsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await quotationSelection().where('q.id', Number(req.params.id)).first();
    if (!row) throw notFound('Quotation not found.');
    res.json({ data: toDto(row) });
  }),
);

quotationsRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(quotationSchema, req.body);
    await assertReferenced('projects', body.projectId, 'Project');
    if (body.validUntil && body.validUntil < body.issueDate) throw badRequest('The validity date cannot be before the issue date.');
    const clientName = await clientNameFor(body.clientId, body.clientName);
    const quoteNumber = body.quoteNumber || (await nextCode('QUO', 'quotations', 'quote_number', true));
    const [id] = await db('quotations').insert({ ...toDb(body), client_name: clientName, quote_number: quoteNumber, created_by: req.user!.id });
    const row = await quotationSelection().where('q.id', Number(id)).first();
    await recordAudit({ action: 'quotation.created', entityType: 'quotation', entityId: Number(id), actor: req.user!, request: req, detail: { quoteNumber } });
    res.status(201).json({ data: toDto(row!) });
  }),
);

quotationsRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('quotations', id, 'Quotation');
    if (existing.status === 'Converted') throw forbidden('Converted quotations are locked.');
    const body = parseBody(quotationUpdate, req.body);
    await assertReferenced('projects', body.projectId, 'Project');
    const issueDate = body.issueDate ?? String(existing.issue_date);
    const validUntil = body.validUntil ?? (existing.valid_until ? String(existing.valid_until) : null);
    if (validUntil && validUntil < issueDate) throw badRequest('The validity date cannot be before the issue date.');
    const updates: Record<string, unknown> = { ...toDb(body), updated_at: new Date() };
    if (body.clientId) updates.client_name = await clientNameFor(body.clientId, body.clientName);
    await db('quotations').where({ id }).update(updates);
    const row = await quotationSelection().where('q.id', id).first();
    await recordAudit({ action: 'quotation.updated', entityType: 'quotation', entityId: id, actor: req.user!, request: req });
    res.json({ data: toDto(row!) });
  }),
);

quotationsRouter.post(
  '/:id/convert',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);

    const invoice = await db.transaction(async (trx) => {
      const quotation = await trx('quotations').where({ id }).forUpdate().first<Record<string, unknown> | undefined>();
      if (!quotation) throw notFound('Quotation not found.');
      if (quotation.status === 'Converted') throw conflict('This quotation has already been converted to an invoice.');
      if (quotation.status === 'Rejected' || quotation.status === 'Expired') throw conflict('Only draft, sent or accepted quotations can be converted.');

      const invoiceNumber = await nextCode('INV', 'invoices', 'invoice_number', true);
      const issueDate = today();
      const [invoiceId] = await trx('invoices').insert({
        invoice_number: invoiceNumber,
        quotation_id: id,
        client_id: quotation.client_id,
        client_name: quotation.client_name,
        project_id: quotation.project_id,
        issue_date: issueDate,
        due_date: addDays(issueDate, 14),
        description: quotation.description,
        amount: quotation.amount,
        amount_received: 0,
        status: 'Sent',
        notes: quotation.notes,
        created_by: req.user!.id,
      });
      await trx('quotations').where({ id }).update({ status: 'Converted', updated_at: new Date() });
      return trx('invoices').where({ id: Number(invoiceId) }).first();
    });

    await recordAudit({ action: 'quotation.converted', entityType: 'quotation', entityId: id, actor: req.user!, request: req, detail: { invoiceId: (invoice as { id?: number }).id } });
    res.status(201).json({ data: toDto(invoice as Record<string, unknown>) });
  }),
);

quotationsRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('quotations', id, 'Quotation');
    const [converted] = await db('invoices').where({ quotation_id: id }).count<[{ count: string }]>('id as count');
    if (Number(converted.count) > 0) throw conflict('This quotation has an invoice. Delete or void the invoice first.');
    await db('quotations').where({ id }).del();
    await recordAudit({ action: 'quotation.deleted', entityType: 'quotation', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);

/* -------------------------------- Invoices ------------------------------- */

export const invoicesRouter = Router();
invoicesRouter.use(requireAuth, requireManager);

const invoiceSchema = z.object({
  invoiceNumber: zOptionalText(30),
  quotationId: zOptionalId,
  clientId: zOptionalId,
  clientName: zOptionalText(190),
  projectId: zOptionalId,
  issueDate: zDate,
  dueDate: zDate,
  description: z.string().trim().min(2).max(4000),
  amount: zMoney.refine((value) => value > 0, 'Amount must be greater than zero.'),
  status: z.enum(['Draft', 'Sent', 'Overdue']).default('Sent'),
  notes: zOptionalText(4000),
});

const invoiceUpdate = invoiceSchema.partial();

const invoiceSelection = () =>
  db('invoices as i')
    .leftJoin('clients as c', 'c.id', 'i.client_id')
    .leftJoin('projects as p', 'p.id', 'i.project_id')
    .leftJoin('quotations as q', 'q.id', 'i.quotation_id')
    .select('i.*', 'c.name as linked_client_name', 'p.name as project_name', 'q.quote_number as quotation_number');

async function recalcInvoice(trx: Knex.Transaction, invoiceId: number): Promise<void> {
  const invoice = await trx('invoices').where({ id: invoiceId }).forUpdate().first<Record<string, unknown> | undefined>();
  if (!invoice) throw notFound('Invoice not found.');
  const sum = await trx('receipts').where({ invoice_id: invoiceId }).sum({ received: 'amount' }).first();
  const received = round2(Number((sum as { received?: string | null } | undefined)?.received ?? 0));

  let status = String(invoice.status);
  if (status !== 'Void' && status !== 'Draft') {
    status = received >= Number(invoice.amount) ? 'Paid' : received > 0 ? 'Part-paid' : String(invoice.due_date) < today() ? 'Overdue' : 'Sent';
  }
  await trx('invoices').where({ id: invoiceId }).update({ amount_received: received, status, updated_at: new Date() });
}

invoicesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows, meta } = await paginateQuery(invoiceSelection(), req, {
      searchColumns: ['i.invoice_number', 'i.client_name', 'i.description'],
      filters: { status: 'i.status', clientId: 'i.client_id', projectId: 'i.project_id' },
      dateRange: { column: 'i.issue_date' },
      sortable: ['issue_date', 'due_date', 'amount', 'created_at', 'invoice_number'],
      defaultSort: [{ column: 'i.issue_date', order: 'desc' }],
      countColumn: 'i.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

invoicesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await invoiceSelection().where('i.id', Number(req.params.id)).first();
    if (!row) throw notFound('Invoice not found.');
    const receipts = await db('receipts').where({ invoice_id: Number(req.params.id) }).orderBy('receipt_date', 'desc');
    res.json({ data: { ...toDto(row), receipts: rowsToDto(receipts as Record<string, unknown>[]) } });
  }),
);

invoicesRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(invoiceSchema, req.body);
    if (body.dueDate < body.issueDate) throw badRequest('The due date cannot be before the issue date.');
    await assertReferenced('quotations', body.quotationId, 'Quotation');
    await assertReferenced('projects', body.projectId, 'Project');
    const clientName = await clientNameFor(body.clientId, body.clientName);
    const invoiceNumber = body.invoiceNumber || (await nextCode('INV', 'invoices', 'invoice_number', true));
    const [id] = await db('invoices').insert({
      ...toDb(body),
      client_name: clientName,
      invoice_number: invoiceNumber,
      amount_received: 0,
      created_by: req.user!.id,
    });
    const row = await invoiceSelection().where('i.id', Number(id)).first();
    await recordAudit({ action: 'invoice.created', entityType: 'invoice', entityId: Number(id), actor: req.user!, request: req, detail: { invoiceNumber } });
    res.status(201).json({ data: toDto(row!) });
  }),
);

invoicesRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('invoices', id, 'Invoice');
    if (['Paid', 'Void'].includes(String(existing.status))) throw forbidden('Paid or void invoices are locked.');
    const body = parseBody(invoiceUpdate, req.body);
    await assertReferenced('quotations', body.quotationId, 'Quotation');
    await assertReferenced('projects', body.projectId, 'Project');

    const issueDate = body.issueDate ?? String(existing.issue_date);
    const dueDate = body.dueDate ?? String(existing.due_date);
    if (dueDate < issueDate) throw badRequest('The due date cannot be before the issue date.');
    const amount = body.amount ?? Number(existing.amount);
    if (amount < Number(existing.amount_received)) throw conflict('The invoice amount cannot be less than the amount already received.');

    const updates: Record<string, unknown> = { ...toDb(body), updated_at: new Date() };
    if (body.clientId) updates.client_name = await clientNameFor(body.clientId, body.clientName);
    await db.transaction(async (trx) => {
      await trx('invoices').where({ id }).update(updates);
      await recalcInvoice(trx, id);
    });
    const row = await invoiceSelection().where('i.id', id).first();
    await recordAudit({ action: 'invoice.updated', entityType: 'invoice', entityId: id, actor: req.user!, request: req });
    res.json({ data: toDto(row!) });
  }),
);

invoicesRouter.post(
  '/:id/void',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const invoice = await findOrThrow<Record<string, unknown>>('invoices', id, 'Invoice');
    if (invoice.status === 'Void') throw conflict('This invoice is already void.');
    if (Number(invoice.amount_received) > 0) throw conflict('This invoice has receipts. Reverse the receipts before voiding.');
    await db('invoices').where({ id }).update({ status: 'Void', updated_at: new Date() });
    await recordAudit({ action: 'invoice.voided', entityType: 'invoice', entityId: id, actor: req.user!, request: req });
    const row = await invoiceSelection().where('i.id', id).first();
    res.json({ data: toDto(row!) });
  }),
);

invoicesRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await findOrThrow('invoices', id, 'Invoice');
    const [receipts] = await db('receipts').where({ invoice_id: id }).count<[{ count: string }]>('id as count');
    if (Number(receipts.count) > 0) throw conflict('This invoice has receipts. Void it instead of deleting it.');
    await db('invoices').where({ id }).del();
    await recordAudit({ action: 'invoice.deleted', entityType: 'invoice', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);

/* -------------------------------- Receipts ------------------------------- */

export const receiptsRouter = Router();
receiptsRouter.use(requireAuth, requireManager);

const receiptSchema = z.object({
  receiptNumber: zOptionalText(30),
  invoiceId: z.coerce.number().int().positive(),
  receiptDate: zDate,
  amount: zMoney.refine((value) => value > 0, 'Amount must be greater than zero.'),
  method: z.enum(['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Cheque', 'Other']).default('Bank transfer'),
  paymentReference: zOptionalText(80),
  notes: zOptionalText(500),
});

const receiptUpdate = receiptSchema.partial().omit({ invoiceId: true });

const receiptSelection = () =>
  db('receipts as r')
    .join('invoices as i', 'i.id', 'r.invoice_id')
    .leftJoin('clients as c', 'c.id', 'i.client_id')
    .select('r.*', 'i.invoice_number', 'i.amount as invoice_amount', 'i.client_name', 'c.name as linked_client_name');

receiptsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows, meta } = await paginateQuery(receiptSelection(), req, {
      searchColumns: ['r.receipt_number', 'i.invoice_number', 'i.client_name', 'r.payment_reference'],
      filters: { invoiceId: 'r.invoice_id', method: 'r.method' },
      dateRange: { column: 'r.receipt_date' },
      sortable: ['receipt_date', 'amount', 'created_at', 'receipt_number'],
      defaultSort: [{ column: 'r.receipt_date', order: 'desc' }],
      countColumn: 'r.id',
    });
    res.json({ data: rowsToDto(rows), meta });
  }),
);

receiptsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await receiptSelection().where('r.id', Number(req.params.id)).first();
    if (!row) throw notFound('Receipt not found.');
    res.json({ data: toDto(row) });
  }),
);

receiptsRouter.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const body = parseBody(receiptSchema, req.body);
    const receiptNumber = body.receiptNumber || (await nextCode('RCP', 'receipts', 'receipt_number', true));

    const id = await db.transaction(async (trx) => {
      const invoice = await trx('invoices').where({ id: body.invoiceId }).forUpdate().first<Record<string, unknown> | undefined>();
      if (!invoice) throw badRequest('Select a valid invoice for this receipt.');
      if (['Draft', 'Void'].includes(String(invoice.status))) throw conflict('Receipts cannot be recorded against a draft or void invoice.');
      const balance = round2(Number(invoice.amount) - Number(invoice.amount_received));
      if (body.amount > balance) throw conflict(`The receipt exceeds the outstanding balance of UGX ${balance.toLocaleString('en-UG')}.`);
      const [receiptId] = await trx('receipts').insert({
        ...toDb(body),
        receipt_number: receiptNumber,
        created_by: req.user!.id,
      });
      await recalcInvoice(trx, body.invoiceId);
      return Number(receiptId);
    });

    const row = await receiptSelection().where('r.id', id).first();
    await recordAudit({ action: 'receipt.created', entityType: 'receipt', entityId: id, actor: req.user!, request: req, detail: { receiptNumber, invoiceId: body.invoiceId, amount: body.amount } });
    res.status(201).json({ data: toDto(row!) });
  }),
);

receiptsRouter.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('receipts', id, 'Receipt');
    const body = parseBody(receiptUpdate, req.body);
    await db.transaction(async (trx) => {
      const invoice = await trx('invoices').where({ id: Number(existing.invoice_id) }).forUpdate().first<Record<string, unknown> | undefined>();
      if (!invoice) throw notFound('Invoice not found.');
      if (['Draft', 'Void'].includes(String(invoice.status))) throw conflict('Receipts cannot be recorded against a draft or void invoice.');
      const otherReceipts = await trx('receipts').where({ invoice_id: existing.invoice_id }).whereNot({ id }).sum({ total: 'amount' }).first();
      const others = Number((otherReceipts as { total?: string | null } | undefined)?.total ?? 0);
      const amount = body.amount ?? Number(existing.amount);
      if (others + amount > Number(invoice.amount) + 0.001) {
        throw conflict(`Receipts would exceed the invoice amount. Maximum for this receipt is UGX ${round2(Number(invoice.amount) - others).toLocaleString('en-UG')}.`);
      }
      await trx('receipts').where({ id }).update({ ...toDb(body), updated_at: new Date() });
      await recalcInvoice(trx, Number(existing.invoice_id));
    });
    const row = await receiptSelection().where('r.id', id).first();
    await recordAudit({ action: 'receipt.updated', entityType: 'receipt', entityId: id, actor: req.user!, request: req });
    res.json({ data: toDto(row!) });
  }),
);

receiptsRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await findOrThrow<Record<string, unknown>>('receipts', id, 'Receipt');
    await db.transaction(async (trx) => {
      await trx('receipts').where({ id }).del();
      await recalcInvoice(trx, Number(existing.invoice_id));
    });
    await recordAudit({ action: 'receipt.deleted', entityType: 'receipt', entityId: id, actor: req.user!, request: req });
    res.status(204).end();
  }),
);
