import { formatMoney } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, StatusBadge } from '../components/ui';

export default function InventoryPage() {
  const { isManager, isAdmin } = useAuth();
  const lookups = useLookups();

  const fields: ResourceField[] = [
    { name: 'name', label: 'Asset name', required: true, minLength: 2, maxLength: 190, span: 2 },
    { name: 'category', label: 'Category', placeholder: 'Camera, lighting, audio…', maxLength: 80, clearable: true },
    { name: 'assetCode', label: 'Asset code', hint: 'Leave blank to auto-generate.', maxLength: 60 },
    { name: 'quantity', label: 'Units', type: 'number', min: 0, max: 1_000_000, step: 1, defaultValue: 1 },
    { name: 'unitCost', label: `Unit cost (${lookups.currency})`, type: 'money', min: 0, max: 1_000_000_000_000, clearable: true },
    { name: 'assetCondition', label: 'Condition', type: 'select', options: ['New', 'Good', 'Fair', 'Needs repair', 'Damaged'].map((value) => ({ value, label: value })), defaultValue: 'Good' },
    { name: 'status', label: 'Status', type: 'select', options: ['Available', 'In Use', 'Reserved', 'Under Repair', 'Retired'].map((value) => ({ value, label: value })), defaultValue: 'Available' },
    { name: 'location', label: 'Location', placeholder: 'Studio, store, branch…', maxLength: 190, clearable: true },
    { name: 'notes', label: 'Notes', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="Resources"
      title="Equipment register"
      subtitle="Track owned equipment, condition, availability and units currently on hire."
      endpoint="/inventory"
      columns={[
        {
          key: 'name',
          header: 'Asset',
          render: (row: Row) => (
            <div>
              <strong>{row.name}</strong>
              <div className="sub-cell">
                {row.assetCode} · {row.category ?? 'Uncategorised'}
              </div>
            </div>
          ),
        },
        {
          key: 'quantity',
          header: 'Units',
          render: (row: Row) => (
            <div>
              <strong>{row.quantity}</strong>
              {Number(row.unitsOnHire) > 0 ? <div className="sub-cell">{row.unitsOnHire} on hire</div> : null}
            </div>
          ),
        },
        { key: 'unitCost', header: 'Unit cost', align: 'right', render: (row: Row) => formatMoney(row.unitCost) },
        { key: 'assetCondition', header: 'Condition', render: (row: Row) => <Badge tone={row.assetCondition === 'New' || row.assetCondition === 'Good' ? 'green' : row.assetCondition === 'Damaged' ? 'red' : 'amber'}>{row.assetCondition}</Badge> },
        { key: 'location', header: 'Location', render: (row: Row) => row.location ?? '—' },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Available', 'In Use', 'Reserved', 'Under Repair', 'Retired'].map((value) => ({ value, label: value })) },
        { name: 'assetCondition', label: 'Conditions', options: ['New', 'Good', 'Fair', 'Needs repair', 'Damaged'].map((value) => ({ value, label: value })) },
      ]}
      searchPlaceholder="Search equipment, codes, categories or locations…"
      canCreate={isManager}
      canEdit={isManager}
      canDelete={isAdmin}
      createLabel="New asset"
      extraInvalidate={[['lookups', 'assets']]}
      transformCreate={(values) => ({ ...values, quantity: values.quantity ?? 1, unitCost: values.unitCost ?? 0 })}
    />
  );
}
