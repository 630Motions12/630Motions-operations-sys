import { formatDate, formatMoney, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge } from '../components/ui';

export default function ReceiptsPage() {
  const { isManager, isAdmin } = useAuth();
  const lookups = useLookups();

  const fields: ResourceField[] = [
    { name: 'invoiceId', label: 'Invoice', type: 'select', options: lookups.invoices, required: true, span: 2, disabledOnEdit: true },
    { name: 'receiptDate', label: 'Receipt date', type: 'date', required: true, defaultValue: todayISO() },
    { name: 'amount', label: `Amount (${lookups.currency})`, type: 'money', min: 0, max: 1_000_000_000_000, required: true },
    { name: 'method', label: 'Payment method', type: 'select', options: ['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Cheque', 'Other'].map((value) => ({ value, label: value })), defaultValue: 'Bank transfer' },
    { name: 'paymentReference', label: 'Payment reference', maxLength: 80, clearable: true },
    { name: 'notes', label: 'Notes', type: 'textarea', maxLength: 500, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="Commercial"
      title="Receipts"
      subtitle="Receipts can never exceed the invoice balance; invoice status recalculates automatically."
      endpoint="/receipts"
      columns={[
        {
          key: 'receiptNumber',
          header: 'Receipt',
          render: (row: Row) => (
            <div>
              <strong>{row.receiptNumber}</strong>
              <div className="sub-cell">{row.invoiceNumber}</div>
            </div>
          ),
        },
        { key: 'clientName', header: 'Client', render: (row: Row) => row.clientName ?? '—' },
        { key: 'receiptDate', header: 'Date', render: (row: Row) => formatDate(row.receiptDate) },
        { key: 'method', header: 'Method', render: (row: Row) => <Badge tone="blue">{row.method}</Badge> },
        { key: 'paymentReference', header: 'Reference', render: (row: Row) => row.paymentReference ?? '—' },
        { key: 'amount', header: 'Amount', align: 'right', render: (row: Row) => <strong>{formatMoney(row.amount)}</strong> },
      ]}
      fields={fields}
      filters={[
        { name: 'method', label: 'Methods', options: ['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Cheque', 'Other'].map((value) => ({ value, label: value })) },
        { name: 'invoiceId', label: 'Invoices', options: lookups.invoices },
      ]}
      searchPlaceholder="Search receipt or invoice numbers, clients or references…"
      canCreate={isManager}
      canEdit={isManager}
      canDelete={isAdmin}
      createLabel="Record receipt"
      dateFilter
      defaultSort="receipt_date"
      extraInvalidate={[['/invoices'], ['dashboard']]}
      emptyTitle="No receipts yet"
      emptyDescription="Record a receipt against an invoice to update its balance and status."
    />
  );
}
