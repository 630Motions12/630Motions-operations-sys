import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, Button, StatusBadge } from '../components/ui';

function HireActions({ row }: { row: Row }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      await api.patch(`/hires/${row.id}`, patch);
    },
    onSuccess: async () => {
      toast.success('Hire updated.');
      await queryClient.invalidateQueries({ queryKey: ['/hires'] });
      await queryClient.invalidateQueries({ queryKey: ['/inventory'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (row.status === 'Reserved') {
    return (
      <>
        <Button variant="subtle" size="sm" loading={mutation.isPending} onClick={() => mutation.mutate({ status: 'Issued' })}>
          Issue
        </Button>
        <Button variant="ghost" size="sm" loading={mutation.isPending} onClick={() => mutation.mutate({ status: 'Cancelled' })}>
          Cancel
        </Button>
      </>
    );
  }
  if (row.status === 'Issued') {
    return (
      <Button variant="subtle" size="sm" loading={mutation.isPending} onClick={() => mutation.mutate({ status: 'Returned' })}>
        Mark returned
      </Button>
    );
  }
  return null;
}

export default function HiresPage() {
  const { isManager, isAdmin } = useAuth();
  const lookups = useLookups();

  const fields: ResourceField[] = [
    { name: 'assetId', label: 'Equipment asset', type: 'select', options: lookups.assets, required: true },
    { name: 'quantity', label: 'Units hired', type: 'number', min: 1, max: 10_000, step: 1, defaultValue: 1, required: true },
    { name: 'clientId', label: 'Linked client', type: 'select', options: lookups.clients, placeholder: 'No linked client', clearable: true },
    { name: 'clientName', label: 'Client name', required: true, minLength: 2, maxLength: 190, hint: 'Overridden by the linked client name when selected.' },
    { name: 'projectId', label: 'Project', type: 'select', options: lookups.projects, placeholder: 'No project', clearable: true },
    { name: 'status', label: 'Status', type: 'select', options: ['Reserved', 'Issued'].map((value) => ({ value, label: value })), defaultValue: 'Reserved' },
    { name: 'startDate', label: 'Start date', type: 'date', required: true },
    { name: 'endDate', label: 'End date', type: 'date', required: true },
    { name: 'dailyRate', label: `Daily rate (${lookups.currency})`, type: 'money', min: 0, max: 1_000_000_000_000, required: true },
    { name: 'notes', label: 'Notes', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="Resources"
      title="Equipment hires"
      subtitle="Reserve, issue and return equipment with availability checks built in."
      endpoint="/hires"
      columns={[
        {
          key: 'hireNumber',
          header: 'Hire',
          render: (row: Row) => (
            <div>
              <strong>{row.hireNumber}</strong>
              <div className="sub-cell">{row.clientName}</div>
            </div>
          ),
        },
        {
          key: 'assetName',
          header: 'Equipment',
          render: (row: Row) => (
            <div>
              <strong>{row.assetName}</strong>
              <div className="sub-cell">
                {row.assetCode} · {row.quantity} unit(s)
              </div>
            </div>
          ),
        },
        {
          key: 'period',
          header: 'Hire period',
          render: (row: Row) => (
            <div>
              {formatDate(row.startDate)} → {formatDate(row.endDate)}
              <div className="sub-cell">{row.status === 'Issued' ? 'Currently issued' : row.status === 'Reserved' ? 'Reserved' : 'Closed'}</div>
            </div>
          ),
        },
        { key: 'dailyRate', header: 'Daily rate', align: 'right', render: (row: Row) => formatMoney(row.dailyRate) },
        { key: 'totalAmount', header: 'Total', align: 'right', render: (row: Row) => <Badge tone="gold">{formatMoney(row.totalAmount)}</Badge> },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Reserved', 'Issued', 'Returned', 'Cancelled'].map((value) => ({ value, label: value })) },
        { name: 'assetId', label: 'Equipment', options: lookups.assets },
        { name: 'clientId', label: 'Clients', options: lookups.clients },
      ]}
      searchPlaceholder="Search hire numbers, clients or equipment…"
      canCreate={isManager}
      canEdit={(row) => isManager && !['Returned', 'Cancelled'].includes(String(row.status))}
      canDelete={isAdmin}
      createLabel="New hire"
      dateFilter
      extraInvalidate={[['/inventory'], ['dashboard']]}
      rowActions={(row) =>
        isManager ? (
          <div className="row" style={{ gap: 4 }}>
            <HireActions row={row} />
          </div>
        ) : null
      }
      formNote="Availability is checked against reserved and issued hires for the selected dates."
    />
  );
}
