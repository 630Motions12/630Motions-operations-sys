import { useEffect, useState } from 'react';
import { MessagesSquare } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { formatDate, formatMoney } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, Meter, StatusBadge } from '../components/ui';
import { ProjectUpdatesModal } from '../components/ProjectUpdatesModal';

export default function ProjectsPage() {
  const { isManager, isAdmin } = useAuth();
  const lookups = useLookups();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const projectParam = searchParams.get('project');

  useEffect(() => {
    const id = Number(projectParam);
    setSelectedProjectId(projectParam && Number.isInteger(id) && id > 0 ? id : null);
  }, [projectParam]);

  const closeUpdates = () => {
    setSelectedProjectId(null);
    const next = new URLSearchParams(searchParams);
    next.delete('project');
    setSearchParams(next, { replace: true });
  };

  const fields: ResourceField[] = [
    { name: 'name', label: 'Project name', required: true, minLength: 2, maxLength: 190, span: 2 },
    { name: 'clientId', label: 'Client', type: 'select', options: lookups.clients, placeholder: 'Internal / no client', clearable: true },
    { name: 'serviceId', label: 'Service line', type: 'select', options: lookups.services, placeholder: 'Select service', clearable: true },
    { name: 'ownerUserId', label: 'Project owner', type: 'select', options: lookups.users, placeholder: 'Unassigned', clearable: true },
    { name: 'budget', label: `Budget (${lookups.currency})`, type: 'money', min: 0 },
    { name: 'startDate', label: 'Start date', type: 'date', clearable: true },
    { name: 'dueDate', label: 'Due date', type: 'date', clearable: true },
    { name: 'status', label: 'Status', type: 'select', options: ['Planning', 'In Progress', 'On Hold', 'Completed', 'Cancelled'].map((value) => ({ value, label: value })), defaultValue: 'Planning' },
    { name: 'description', label: 'Description', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
  ];

  return (
    <>
      <ResourcePage
      eyebrow="Daily operations"
      title="Projects"
      subtitle="Client work, budgets and delivery owners across every service line."
      endpoint="/projects"
      columns={[
        {
          key: 'name',
          header: 'Project',
          render: (row: Row) => (
            <div>
              <strong>{row.name}</strong>
              <div className="sub-cell">
                {row.projectCode} · {row.clientName ?? 'Internal'}
              </div>
            </div>
          ),
        },
        { key: 'serviceName', header: 'Service', render: (row: Row) => row.serviceName ?? '—' },
        { key: 'ownerName', header: 'Owner', render: (row: Row) => row.ownerName ?? <span className="muted">Unassigned</span> },
        {
          key: 'budget',
          header: 'Budget',
          align: 'right',
          render: (row: Row) => (
            <div>
              <strong>{formatMoney(row.budget)}</strong>
              {row.budgetUtilization !== null ? (
                <div style={{ width: 110, marginTop: 4 }}>
                  <Meter value={Number(row.budgetUtilization)} tone={Number(row.budgetUtilization) > 100 ? 'red' : 'gold'} />
                </div>
              ) : null}
            </div>
          ),
        },
        { key: 'dueDate', header: 'Due', render: (row: Row) => (row.dueDate ? formatDate(row.dueDate) : '—') },
        {
          key: 'margin',
          header: 'Margin',
          align: 'right',
          render: (row: Row) => (
            <Badge tone={Number(row.recordedMargin) >= 0 ? 'green' : 'red'}>{formatMoney(row.recordedMargin)}</Badge>
          ),
        },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Planning', 'In Progress', 'On Hold', 'Completed', 'Cancelled'].map((value) => ({ value, label: value })) },
        { name: 'clientId', label: 'Clients', options: lookups.clients },
        { name: 'serviceId', label: 'Service lines', options: lookups.services },
      ]}
      searchPlaceholder="Search projects, clients or project codes…"
      canCreate={isManager}
      canEdit={isManager}
      canDelete={isAdmin}
      createLabel="New project"
      extraInvalidate={[['dashboard'], ['/reports']]}
      transformCreate={(values) => ({ ...values, budget: values.budget ?? 0 })}
      rowActions={(row) => (
        <button type="button" className="icon-btn" title="Client updates" aria-label="Client updates" onClick={() => setSelectedProjectId(Number(row.id))}>
          <MessagesSquare size={15} />
        </button>
      )}
      />
      <ProjectUpdatesModal projectId={selectedProjectId} onClose={closeUpdates} />
    </>
  );
}
