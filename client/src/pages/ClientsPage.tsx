import { formatDate } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { StatusBadge } from '../components/ui';

export default function ClientsPage() {
  const { isManager, isAdmin } = useAuth();

  const fields: ResourceField[] = [
    { name: 'name', label: 'Client / organisation', required: true, minLength: 2, maxLength: 190, span: 2 },
    { name: 'contactName', label: 'Primary contact', maxLength: 150, clearable: true },
    { name: 'email', label: 'Email', type: 'email', maxLength: 190, clearable: true },
    { name: 'phone', label: 'Phone', maxLength: 50, clearable: true },
    { name: 'status', label: 'Status', type: 'select', options: [{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }], defaultValue: 'Active' },
    { name: 'address', label: 'Address', maxLength: 255, clearable: true, span: 2 },
    { name: 'notes', label: 'Notes', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="Daily operations"
      title="Clients"
      subtitle="A single client record feeds quotations, invoices, projects and equipment hires."
      endpoint="/clients"
      columns={[
        {
          key: 'name',
          header: 'Client',
          render: (row: Row) => (
            <div>
              <strong>{row.name}</strong>
              <div className="sub-cell">
                {row.clientCode} · {row.contactName ?? 'No contact'}
              </div>
            </div>
          ),
        },
        {
          key: 'contact',
          header: 'Contact',
          render: (row: Row) => (
            <div>
              <div>{row.email ?? '—'}</div>
              <div className="sub-cell">{row.phone ?? '—'}</div>
            </div>
          ),
        },
        { key: 'address', header: 'Address', render: (row: Row) => row.address ?? '—' },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
        { key: 'createdAt', header: 'Added', render: (row: Row) => formatDate(row.createdAt) },
      ]}
      fields={fields}
      filters={[{ name: 'status', label: 'Statuses', options: [{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }] }]}
      searchPlaceholder="Search clients, contacts, email or phone…"
      canCreate={isManager}
      canEdit={isManager}
      canDelete={isAdmin}
      createLabel="New client"
      extraInvalidate={[['lookups']]}
      emptyTitle="No clients yet"
      emptyDescription="Add your first client to start quoting, invoicing and running projects."
    />
  );
}
