import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRightLeft, Printer } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Button, ConfirmDialog, StatusBadge } from '../components/ui';

function ConvertQuotation({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<Row>(`/quotations/${row.id}/convert`);
      return response.data;
    },
    onSuccess: async (invoice) => {
      toast.success('Quotation converted to an invoice.');
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['/quotations'] });
      await queryClient.invalidateQueries({ queryKey: ['/invoices'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/invoices/${invoice.id}`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (['Converted', 'Rejected', 'Expired'].includes(String(row.status))) return null;

  return (
    <>
      <Button variant="subtle" size="sm" icon={<ArrowRightLeft size={13} />} onClick={() => setOpen(true)}>
        Convert
      </Button>
      <ConfirmDialog
        open={open}
        tone="gold"
        title="Convert quotation"
        message={`Create an invoice for ${row.quoteNumber} (${formatMoney(row.amount)}) and lock the quotation?`}
        confirmLabel="Convert to invoice"
        busy={mutation.isPending}
        onCancel={() => setOpen(false)}
        onConfirm={() => mutation.mutate()}
      />
    </>
  );
}

export default function QuotationsPage() {
  const { isAdmin, isManager } = useAuth();
  const lookups = useLookups();

  const fields: ResourceField[] = [
    { name: 'clientId', label: 'Client', type: 'select', options: lookups.clients, placeholder: 'Select or type a name', clearable: true },
    { name: 'clientName', label: 'Client name', hint: 'Use when the client is not yet in the register.', maxLength: 190, clearable: true },
    { name: 'projectId', label: 'Project', type: 'select', options: lookups.projects, placeholder: 'No project', clearable: true },
    { name: 'status', label: 'Status', type: 'select', options: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Expired'].map((value) => ({ value, label: value })), defaultValue: 'Draft' },
    { name: 'issueDate', label: 'Issue date', type: 'date', required: true, defaultValue: todayISO() },
    { name: 'validUntil', label: 'Valid until', type: 'date', clearable: true },
    { name: 'description', label: 'Scope / description', type: 'textarea', span: 2, required: true, minLength: 2, maxLength: 4000 },
    { name: 'amount', label: `Amount (${lookups.currency})`, type: 'money', min: 0, max: 1_000_000_000_000, required: true },
    { name: 'notes', label: 'Notes and terms', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="Commercial"
      title="Quotations"
      subtitle="Issue quotations, track acceptance and convert accepted work into invoices without retyping."
      endpoint="/quotations"
      columns={[
        {
          key: 'quoteNumber',
          header: 'Quotation',
          render: (row: Row) => (
            <div>
              <strong>{row.quoteNumber}</strong>
              <div className="sub-cell">{row.clientName}</div>
            </div>
          ),
        },
        {
          key: 'description',
          header: 'Scope',
          render: (row: Row) => <span title={String(row.description)}>{String(row.description).length > 70 ? `${String(row.description).slice(0, 70)}…` : row.description}</span>,
        },
        {
          key: 'issueDate',
          header: 'Issued / valid',
          render: (row: Row) => (
            <div>
              {formatDate(row.issueDate)}
              <div className="sub-cell">{row.validUntil ? `Valid to ${formatDate(row.validUntil)}` : 'No expiry'}</div>
            </div>
          ),
        },
        { key: 'amount', header: 'Amount', align: 'right', render: (row: Row) => <strong>{formatMoney(row.amount)}</strong> },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Expired', 'Converted'].map((value) => ({ value, label: value })) },
        { name: 'clientId', label: 'Clients', options: lookups.clients },
      ]}
      searchPlaceholder="Search quotation numbers, clients or scope…"
      canCreate={isManager}
      canEdit={(row) => isManager && row.status !== 'Converted'}
      canDelete={isAdmin}
      createLabel="New quotation"
      dateFilter
      defaultSort="issue_date"
      extraInvalidate={[['dashboard']]}
      rowActions={(row) => (
        <>
          <ConvertQuotation row={row} />
          <Link to={`/print/quotation/${row.id}`} target="_blank" rel="noreferrer" className="icon-btn" title="Print quotation" aria-label="Print quotation">
            <Printer size={15} />
          </Link>
        </>
      )}
      emptyTitle="No quotations yet"
      emptyDescription="Draft a quotation for a client and convert it to an invoice when accepted."
    />
  );
}
