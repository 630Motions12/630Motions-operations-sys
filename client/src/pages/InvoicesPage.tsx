import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Ban, Eye, Printer } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { addDaysISO, formatDate, formatMoney, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, ConfirmDialog, StatusBadge } from '../components/ui';

function VoidInvoice({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: async () => {
      await api.post(`/invoices/${row.id}/void`);
    },
    onSuccess: async () => {
      toast.success('Invoice voided.');
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['/invoices'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (row.status === 'Void') return null;

  return (
    <>
      <button type="button" className="icon-btn" title="Void invoice" aria-label="Void invoice" onClick={() => setOpen(true)}>
        <Ban size={15} />
      </button>
      <ConfirmDialog
        open={open}
        title="Void invoice"
        message={`Void ${row.invoiceNumber}? Voiding is only possible when no receipts have been recorded.`}
        confirmLabel="Void invoice"
        busy={mutation.isPending}
        onCancel={() => setOpen(false)}
        onConfirm={() => mutation.mutate()}
      />
    </>
  );
}

export default function InvoicesPage() {
  const { isAdmin, isManager } = useAuth();
  const lookups = useLookups();
  const quotationsQuery = useQuery({
    queryKey: ['/quotations', 'invoice-options'],
    queryFn: async () => {
      const response = await api.get<Row[]>('/quotations', { pageSize: 200 });
      return response.data ?? [];
    },
  });
  const quotationOptions = quotationsQuery.data?.map((quotation) => ({
    value: Number(quotation.id),
    label: `${quotation.quoteNumber} · ${quotation.clientName} · ${formatMoney(quotation.amount)}`,
  })) ?? [];

  const fields: ResourceField[] = [
    { name: 'clientId', label: 'Client', type: 'select', options: lookups.clients, placeholder: 'Select or type a name', clearable: true },
    { name: 'clientName', label: 'Client name', hint: 'Use when the client is not yet in the register.', maxLength: 190, clearable: true },
    { name: 'quotationId', label: 'Linked quotation', type: 'select', options: quotationOptions, placeholder: 'Not linked', clearable: true },
    { name: 'projectId', label: 'Project', type: 'select', options: lookups.projects, placeholder: 'No project', clearable: true },
    { name: 'status', label: 'Status', type: 'select', options: [{ value: 'Draft', label: 'Draft' }, { value: 'Sent', label: 'Sent' }], defaultValue: 'Sent' },
    { name: 'issueDate', label: 'Issue date', type: 'date', required: true, defaultValue: todayISO() },
    { name: 'dueDate', label: 'Due date', type: 'date', required: true, defaultValue: addDaysISO(todayISO(), 14) },
    { name: 'description', label: 'Description', type: 'textarea', span: 2, required: true, minLength: 2, maxLength: 4000 },
    { name: 'amount', label: `Amount (${lookups.currency})`, type: 'money', min: 0, max: 1_000_000_000_000, required: true },
    { name: 'notes', label: 'Notes and payment terms', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="Commercial"
      title="Invoices"
      subtitle="Issue invoices, record receipts and let the system derive paid, part-paid and overdue status."
      endpoint="/invoices"
      columns={[
        {
          key: 'invoiceNumber',
          header: 'Invoice',
          render: (row: Row) => (
            <div>
              <strong>{row.invoiceNumber}</strong>
              <div className="sub-cell">{row.clientName}</div>
            </div>
          ),
        },
        {
          key: 'dates',
          header: 'Issued / due',
          render: (row: Row) => (
            <div>
              {formatDate(row.issueDate)}
              <div className="sub-cell">Due {formatDate(row.dueDate)}</div>
            </div>
          ),
        },
        { key: 'amount', header: 'Amount', align: 'right', render: (row: Row) => formatMoney(row.amount) },
        { key: 'amountReceived', header: 'Received', align: 'right', render: (row: Row) => formatMoney(row.amountReceived) },
        {
          key: 'balanceDue',
          header: 'Balance',
          align: 'right',
          render: (row: Row) => <Badge tone={Number(row.balanceDue) > 0 ? 'amber' : 'green'}>{formatMoney(row.balanceDue)}</Badge>,
        },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Draft', 'Sent', 'Part-paid', 'Paid', 'Overdue', 'Void'].map((value) => ({ value, label: value })) },
        { name: 'clientId', label: 'Clients', options: lookups.clients },
      ]}
      searchPlaceholder="Search invoice numbers, clients or descriptions…"
      canCreate={isManager}
      canEdit={(row) => isManager && !['Paid', 'Void'].includes(String(row.status))}
      canDelete={isAdmin}
      createLabel="New invoice"
      dateFilter
      defaultSort="issue_date"
      extraInvalidate={[['dashboard']]}
      rowActions={(row) => (
        <>
          <Link to={`/invoices/${row.id}`} className="icon-btn" title="Open invoice" aria-label="Open invoice">
            <Eye size={15} />
          </Link>
          <Link to={`/print/invoice/${row.id}`} target="_blank" rel="noreferrer" className="icon-btn" title="Print invoice" aria-label="Print invoice">
            <Printer size={15} />
          </Link>
          <VoidInvoice row={row} />
        </>
      )}
      emptyTitle="No invoices yet"
      emptyDescription="Raise an invoice directly or convert an accepted quotation."
    />
  );
}
