import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Plus, Printer, ReceiptText, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { DataTable } from '../components/DataTable';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  ErrorState,
  Field,
  Loader,
  Meter,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';

export default function InvoiceDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { isAdmin } = useAuth();

  const query = useQuery({
    queryKey: ['invoice', id],
    enabled: Boolean(id),
    queryFn: async () => (await api.get<Row & { receipts: Row[] }>(`/invoices/${id}`)).data,
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ receiptDate: todayISO(), amount: '', method: 'Bank transfer', paymentReference: '', notes: '' });
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<Row | null>(null);

  const createReceipt = useMutation({
    mutationFn: async () => {
      const amount = Number(form.amount);
      if (!amount || amount <= 0) throw new Error('Enter a receipt amount greater than zero.');
      if (amount > Number(query.data?.balanceDue ?? 0) + 0.001) throw new Error('The receipt cannot exceed the outstanding balance.');
      await api.post('/receipts', {
        invoiceId: Number(id),
        receiptDate: form.receiptDate,
        amount,
        method: form.method,
        paymentReference: form.paymentReference || undefined,
        notes: form.notes || undefined,
      });
    },
    onSuccess: async () => {
      toast.success('Receipt recorded and invoice balance updated.');
      setOpen(false);
      setForm({ receiptDate: todayISO(), amount: '', method: 'Bank transfer', paymentReference: '', notes: '' });
      await queryClient.invalidateQueries({ queryKey: ['invoice', id] });
      await queryClient.invalidateQueries({ queryKey: ['/invoices'] });
      await queryClient.invalidateQueries({ queryKey: ['/receipts'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const deleteReceipt = useMutation({
    mutationFn: async (receipt: Row) => {
      await api.delete(`/receipts/${receipt.id}`);
    },
    onSuccess: async () => {
      toast.success('Receipt reversed.');
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['invoice', id] });
      await queryClient.invalidateQueries({ queryKey: ['/invoices'] });
      await queryClient.invalidateQueries({ queryKey: ['/receipts'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (query.isLoading) return <Loader label="Opening invoice…" />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const invoice = query.data;
  const receipts = invoice.receipts ?? [];
  const paidPercent = Number(invoice.amount) > 0 ? (Number(invoice.amountReceived) / Number(invoice.amount)) * 100 : 0;
  const canReceive = !['Void', 'Draft'].includes(String(invoice.status));

  return (
    <div>
      <PageHeader
        eyebrow="Invoice"
        title={String(invoice.invoiceNumber)}
        subtitle={`${invoice.clientName} · issued ${formatDate(invoice.issueDate)} · due ${formatDate(invoice.dueDate)}`}
        actions={
          <>
            <Button variant="ghost" icon={<ChevronLeft size={15} />} onClick={() => navigate('/invoices')}>
              All invoices
            </Button>
            <Link to={`/print/invoice/${id}`} target="_blank" rel="noreferrer">
              <Button variant="ghost" icon={<Printer size={15} />}>
                Print
              </Button>
            </Link>
            {canReceive ? (
              <Button variant="gold" icon={<Plus size={15} />} onClick={() => setOpen(true)}>
                Record receipt
              </Button>
            ) : null}
          </>
        }
      />

      <div className="dashboard-grid">
        <Card>
          <CardHeader title="Invoice details" subtitle="Commercial terms and linked records" />
          <dl className="kv">
            <dt>Status</dt>
            <dd>
              <StatusBadge status={invoice.status} />
            </dd>
            <dt>Client</dt>
            <dd>{invoice.clientName}</dd>
            <dt>Project</dt>
            <dd>{invoice.projectName ?? '—'}</dd>
            <dt>Quotation</dt>
            <dd>{invoice.quotationNumber ?? '—'}</dd>
            <dt>Issue date</dt>
            <dd>{formatDate(invoice.issueDate)}</dd>
            <dt>Due date</dt>
            <dd>{formatDate(invoice.dueDate)}</dd>
            <dt>Description</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{invoice.description}</dd>
            <dt>Notes</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{invoice.notes ?? '—'}</dd>
          </dl>
        </Card>

        <div className="stack">
          <Card>
            <CardHeader title="Payment position" subtitle={`${receipts.length} receipt(s) recorded`} />
            <div className="report-totals">
              <div className="report-total">
                <small>Invoice amount</small>
                <strong>{formatMoney(invoice.amount)}</strong>
              </div>
              <div className="report-total">
                <small>Received</small>
                <strong style={{ color: 'var(--green)' }}>{formatMoney(invoice.amountReceived)}</strong>
              </div>
              <div className="report-total">
                <small>Balance due</small>
                <strong style={{ color: Number(invoice.balanceDue) > 0 ? 'var(--red)' : 'var(--green)' }}>{formatMoney(invoice.balanceDue)}</strong>
              </div>
            </div>
            <Meter value={paidPercent} tone={paidPercent >= 100 ? 'green' : 'gold'} />
            <p className="muted small mt-16">
              {paidPercent >= 100
                ? 'This invoice is fully settled.'
                : `${Math.round(paidPercent)}% settled. Status updates automatically as receipts are recorded or reversed.`}
            </p>
          </Card>

          <Card tone="gold">
            <div className="row" style={{ gap: 10 }}>
              <ReceiptText size={18} />
              <div>
                <strong>{Number(invoice.balanceDue) > 0 ? 'Outstanding balance' : 'Fully paid'}</strong>
                <p className="muted small">
                  {Number(invoice.balanceDue) > 0
                    ? `${formatMoney(invoice.balanceDue)} is still due on this invoice.`
                    : 'No further receipts are required.'}
                </p>
              </div>
              <Badge tone={Number(invoice.balanceDue) > 0 ? 'amber' : 'green'}>{Number(invoice.balanceDue) > 0 ? 'Open' : 'Settled'}</Badge>
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-24">
        <CardHeader title="Receipts" subtitle="Each receipt updates the invoice balance and status atomically." />
        <DataTable
          columns={[
            { key: 'receiptDate', header: 'Date', render: (row) => formatDate(row.receiptDate) },
            { key: 'receiptNumber', header: 'Receipt', render: (row) => <strong>{row.receiptNumber}</strong> },
            { key: 'method', header: 'Method', render: (row) => <Badge tone="blue">{row.method}</Badge> },
            { key: 'paymentReference', header: 'Reference', render: (row) => row.paymentReference ?? '—' },
            { key: 'notes', header: 'Notes', render: (row) => row.notes ?? '—' },
            { key: 'amount', header: 'Amount', align: 'right', render: (row) => <strong>{formatMoney(row.amount)}</strong> },
          ]}
          rows={receipts}
          emptyTitle="No receipts recorded"
          emptyDescription="Receipts appear here once payment is received."
          actions={
            isAdmin
              ? (row) => (
                  <button type="button" className="icon-btn" title="Reverse receipt" aria-label="Reverse receipt" onClick={() => setDeleting(row)}>
                    <Trash2 size={15} />
                  </button>
                )
              : undefined
          }
        />
      </Card>

      <Modal
        open={open}
        title="Record receipt"
        subtitle={`${invoice.invoiceNumber} · outstanding ${formatMoney(invoice.balanceDue)}`}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="gold"
              loading={createReceipt.isPending}
              onClick={() => {
                setFormError('');
                createReceipt.mutate();
              }}
            >
              Record receipt
            </Button>
          </>
        }
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            createReceipt.mutate();
          }}
        >
          <Field label="Receipt date" required>
            <input className="input" type="date" value={form.receiptDate} onChange={(event) => setForm({ ...form, receiptDate: event.target.value })} />
          </Field>
          <Field label="Amount" required hint={`Maximum ${formatMoney(invoice.balanceDue)}`}>
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={form.amount}
              onChange={(event) => setForm({ ...form, amount: event.target.value })}
            />
          </Field>
          <Field label="Method">
            <select className="select" value={form.method} onChange={(event) => setForm({ ...form, method: event.target.value })}>
              {['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Cheque', 'Other'].map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payment reference">
            <input className="input" value={form.paymentReference} onChange={(event) => setForm({ ...form, paymentReference: event.target.value })} />
          </Field>
          <Field label="Notes" className="span-2">
            <textarea className="textarea" rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          {formError ? <p className="form-error span-2">{formError}</p> : null}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Reverse receipt"
        message={`Reverse receipt ${deleting?.receiptNumber ?? ''}? The invoice balance and status will be recalculated.`}
        confirmLabel="Reverse receipt"
        busy={deleteReceipt.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && deleteReceipt.mutate(deleting)}
      />
    </div>
  );
}
