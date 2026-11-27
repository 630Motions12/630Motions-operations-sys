import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { daysBetween, formatDate } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, Button, Field, Modal, StatusBadge } from '../components/ui';

function DecisionActions({ row }: { row: Row }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  const mutation = useMutation({
    mutationFn: async (payload: { decision: 'Approved' | 'Rejected'; note: string }) => {
      await api.post(`/leave/${row.id}/decision`, payload);
    },
    onSuccess: async () => {
      toast.success('Leave request decided.');
      setRejecting(false);
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['/leave'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (row.status !== 'Pending') {
    return row.decisionNote ? <span className="muted small">{row.decisionNote}</span> : null;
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
        title="Reject leave request"
        subtitle={`${row.employeeName} · ${formatDate(row.startDate)} → ${formatDate(row.endDate)}`}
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
                  toast.error('A reason is required when rejecting leave.');
                  return;
                }
                mutation.mutate({ decision: 'Rejected', note: note.trim() });
              }}
            >
              Reject request
            </Button>
          </>
        }
      >
        <Field label="Reason for rejection" required hint="The employee will see this note.">
          <textarea className="textarea" rows={4} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </Modal>
    </>
  );
}

export default function LeavePage() {
  const { isManager, isAdmin, user } = useAuth();
  const lookups = useLookups();

  const fields: ResourceField[] = [
    ...(isManager ? ([{ name: 'employeeId', label: 'Employee', type: 'select', options: lookups.employees, required: true }] as ResourceField[]) : []),
    { name: 'leaveType', label: 'Leave type', type: 'select', options: ['Annual', 'Sick', 'Personal', 'Maternity', 'Paternity', 'Unpaid', 'Other'].map((value) => ({ value, label: value })), defaultValue: 'Annual' },
    { name: 'startDate', label: 'Start date', type: 'date', required: true },
    { name: 'endDate', label: 'End date', type: 'date', required: true },
    { name: 'reason', label: 'Reason and handover notes', type: 'textarea', span: 2, required: true, minLength: 5, maxLength: 4000 },
  ];

  return (
    <ResourcePage
      eyebrow="People & payroll"
      title="Leave"
      subtitle={isAdmin ? 'Review pending requests. Decisions are locked once made.' : 'Request leave and follow approval status. Decisions are recorded in the audit trail.'}
      endpoint="/leave"
      columns={[
        {
          key: 'employeeName',
          header: 'Employee',
          render: (row: Row) => (
            <div>
              <strong>{row.employeeName}</strong>
              <div className="sub-cell">{row.serviceName ?? 'Unassigned'}</div>
            </div>
          ),
        },
        { key: 'leaveType', header: 'Type', render: (row: Row) => <Badge tone="blue">{row.leaveType}</Badge> },
        {
          key: 'period',
          header: 'Period',
          render: (row: Row) => (
            <div>
              {formatDate(row.startDate)} → {formatDate(row.endDate)}
              <div className="sub-cell">
                {row.days ?? daysBetween(String(row.startDate), String(row.endDate))} day(s)
              </div>
            </div>
          ),
        },
        {
          key: 'reason',
          header: 'Reason',
          render: (row: Row) => <span title={String(row.reason)}>{String(row.reason).length > 70 ? `${String(row.reason).slice(0, 70)}…` : row.reason}</span>,
        },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
        {
          key: 'decision',
          header: 'Decision',
          render: (row: Row) =>
            row.status === 'Pending' ? (
              <span className="muted small">Awaiting review</span>
            ) : (
              <div>
                <div>{row.decidedByName ?? 'Management'}</div>
                <div className="sub-cell">{row.decisionNote ?? formatDate(row.decidedAt)}</div>
              </div>
            ),
        },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Pending', 'Approved', 'Rejected'].map((value) => ({ value, label: value })) },
        { name: 'leaveType', label: 'Leave types', options: ['Annual', 'Sick', 'Personal', 'Maternity', 'Paternity', 'Unpaid', 'Other'].map((value) => ({ value, label: value })) },
        ...(isManager ? [{ name: 'employeeId', label: 'Employees', options: lookups.employees }] : []),
      ]}
      searchPlaceholder="Search employees or reasons…"
      canCreate
      canEdit={(row) => String(row.status) === 'Pending' && (isManager || Number(row.userId) === user?.id)}
      canDelete={isManager}
      createLabel="Request leave"
      dateFilter
      defaultSort="start_date"
      extraInvalidate={[['dashboard']]}
      rowActions={(row) => (isAdmin && row.status === 'Pending' ? <DecisionActions row={row} /> : null)}
      emptyTitle="No leave requests"
      emptyDescription="Submit a leave request with handover notes for management review."
    />
  );
}
