import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, Button, Field, Modal, StatusBadge } from '../components/ui';

function ApprovalActions({ row }: { row: Row }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  const mutation = useMutation({
    mutationFn: async (payload: { decision: 'Approved' | 'Rejected'; note: string }) => {
      await api.post(`/finance/${row.id}/decision`, payload);
    },
    onSuccess: async () => {
      toast.success('Transaction decided.');
      setRejecting(false);
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['/finance'] });
      await queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (row.approvalStatus !== 'Pending') {
    return row.approvalNote ? <span className="muted small" title={String(row.approvalNote)}>{row.approvalNote}</span> : null;
  }
  if (Number(row.createdBy) === user?.id) {
    return <span className="muted small">Awaiting another admin</span>;
  }

  return (
    <>
      <Button variant="subtle" size="sm" icon={<Check size={13} />} loading={mutation.isPending} onClick={() => mutation.mutate({ decision: 'Approved', note: '' })}>
        Approve
      </Button>
      <Button variant="ghost" size="sm" icon={<X size={13} />} onClick={() => setRejecting(true)}>
        Reject
      </Button>
      <Modal
        open={rejecting}
        title="Reject transaction"
        subtitle={`${row.description} · ${formatMoney(row.amount)}`}
        onClose={() => setRejecting(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={mutation.isPending}
              onClick={() => {
                if (!note.trim()) {
                  toast.error('A reason is required when rejecting a transaction.');
                  return;
                }
                mutation.mutate({ decision: 'Rejected', note: note.trim() });
              }}
            >
              Reject transaction
            </Button>
          </>
        }
      >
        <Field label="Reason for rejection" required>
          <textarea className="textarea" rows={4} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </Modal>
    </>
  );
}

export default function FinancePage() {
  const { isManager, isAdmin } = useAuth();
  const lookups = useLookups();
  const yearStart = `${new Date().getFullYear()}-01-01`;

  const summaryQuery = useQuery({
    queryKey: ['finance-summary', yearStart],
    queryFn: async () => (await api.get<{ income: number; expenses: number; net: number }>('/finance/summary', { from: yearStart, to: todayISO() })).data,
  });

  const fields: ResourceField[] = [
    { name: 'txnType', label: 'Transaction type', type: 'select', options: [{ value: 'Income', label: 'Income' }, { value: 'Expense', label: 'Expense' }], defaultValue: 'Expense', required: true },
    { name: 'txnDate', label: 'Transaction date', type: 'date', required: true, defaultValue: todayISO() },
    { name: 'description', label: 'Description', required: true, minLength: 2, maxLength: 255, span: 2 },
    { name: 'category', label: 'Category', placeholder: 'e.g. Rent, Internet, Production', suggestions: ['Rent', 'Water', 'Electricity', 'Transport', 'Staff food', 'Allowance', 'Salary', 'Internet', 'Production', 'Software', 'Equipment', 'Operations', 'Project income'], maxLength: 80, clearable: true },
    { name: 'reference', label: 'Reference', maxLength: 60, clearable: true },
    { name: 'amount', label: `Amount (${lookups.currency})`, type: 'money', min: 0, max: 1_000_000_000_000, required: true },
    { name: 'status', label: 'Payment status', type: 'select', options: ['Pending', 'Part-paid', 'Paid', 'Overdue'].map((value) => ({ value, label: value })), defaultValue: 'Paid' },
    { name: 'dueDate', label: 'Due date', type: 'date', clearable: true },
    { name: 'counterparty', label: 'Counterparty', maxLength: 190, clearable: true, span: 2 },
    { name: 'projectId', label: 'Project', type: 'select', options: lookups.projects, placeholder: 'No project', clearable: true },
    { name: 'clientId', label: 'Client', type: 'select', options: lookups.clients, placeholder: 'No client', clearable: true },
  ];

  const summary = (
    <div className="payroll-summary">
      <div className="payroll-total">
        <small>Approved income · {new Date().getFullYear()}</small>
        <strong style={{ color: 'var(--green)' }}>{formatMoney(summaryQuery.data?.income ?? 0)}</strong>
      </div>
      <div className="payroll-total">
        <small>Approved expenses · {new Date().getFullYear()}</small>
        <strong style={{ color: 'var(--red)' }}>{formatMoney(summaryQuery.data?.expenses ?? 0)}</strong>
      </div>
      <div className="payroll-total">
        <small>Net position</small>
        <strong>{formatMoney(summaryQuery.data?.net ?? 0)}</strong>
      </div>
      <div className="payroll-total">
        <small>Control</small>
        <strong style={{ fontSize: 15 }}>Maker-checker enforced</strong>
      </div>
    </div>
  );

  return (
    <ResourcePage
      eyebrow="Commercial"
      title="Finance register"
      subtitle="Every income and expense needs a different administrator's approval before it counts."
      endpoint="/finance"
      columns={[
        {
          key: 'txnDate',
          header: 'Date',
          render: (row: Row) => (
            <div>
              {formatDate(row.txnDate)}
              <div className="sub-cell">{row.reference ?? 'No reference'}</div>
            </div>
          ),
        },
        {
          key: 'description',
          header: 'Transaction',
          render: (row: Row) => (
            <div>
              <strong>{row.description}</strong>
              <div className="sub-cell">
                {row.category ?? 'Uncategorised'} · {row.projectName ?? row.clientName ?? row.counterparty ?? 'General'}
              </div>
            </div>
          ),
        },
        { key: 'txnType', header: 'Type', render: (row: Row) => <Badge tone={row.txnType === 'Income' ? 'green' : 'red'}>{row.txnType}</Badge> },
        {
          key: 'amount',
          header: 'Amount',
          align: 'right',
          render: (row: Row) => (
            <strong style={{ color: row.txnType === 'Income' ? 'var(--green)' : 'var(--red)' }}>{formatMoney(row.amount)}</strong>
          ),
        },
        { key: 'status', header: 'Payment', render: (row: Row) => <StatusBadge status={row.status} /> },
        {
          key: 'approvalStatus',
          header: 'Approval',
          render: (row: Row) => (
            <div>
              <StatusBadge status={row.approvalStatus} />
              <div className="sub-cell">{row.approvedByName ?? row.createdByName ?? '—'}</div>
            </div>
          ),
        },
      ]}
      fields={fields}
      filters={[
        { name: 'txnType', label: 'Types', options: [{ value: 'Income', label: 'Income' }, { value: 'Expense', label: 'Expense' }] },
        { name: 'approvalStatus', label: 'Approval statuses', options: ['Pending', 'Approved', 'Rejected'].map((value) => ({ value, label: value })) },
        { name: 'status', label: 'Payment statuses', options: ['Pending', 'Part-paid', 'Paid', 'Overdue', 'Void'].map((value) => ({ value, label: value })) },
        { name: 'projectId', label: 'Projects', options: lookups.projects },
        { name: 'clientId', label: 'Clients', options: lookups.clients },
      ]}
      searchPlaceholder="Search descriptions, references, categories or counterparties…"
      canCreate={isManager}
      canEdit={(row) => isManager && row.approvalStatus !== 'Approved' && row.status !== 'Void'}
      canDelete={isAdmin}
      createLabel="New transaction"
      dateFilter
      defaultSort="txn_date"
      summary={summary}
      extraInvalidate={[['finance-summary'], ['dashboard']]}
      rowActions={(row) => (isAdmin && row.approvalStatus === 'Pending' ? <ApprovalActions row={row} /> : null)}
      formNote="New and edited transactions are set to Pending approval. Approved records are locked; record a correcting transaction instead."
    />
  );
}
