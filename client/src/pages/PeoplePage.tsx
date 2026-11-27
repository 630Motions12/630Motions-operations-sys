import { useQueryClient } from '@tanstack/react-query';
import { FileDown, FileUp, FileX } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useLookups } from '../components/LookupContext';
import { useToast } from '../components/ToastProvider';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, StatusBadge } from '../components/ui';

export default function PeoplePage() {
  const { isAdmin } = useAuth();
  const lookups = useLookups();
  const toast = useToast();
  const queryClient = useQueryClient();

  const uploadCv = async (employee: Row, file: File) => {
    try {
      await api.upload(`/people/${employee.id}/cv`, file);
      toast.success(`CV uploaded for ${employee.fullName}.`);
      await queryClient.invalidateQueries({ queryKey: ['/people'] });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const removeCv = async (employee: Row) => {
    try {
      await api.delete(`/people/${employee.id}/cv`);
      toast.success('CV removed.');
      await queryClient.invalidateQueries({ queryKey: ['/people'] });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const downloadCv = async (employee: Row) => {
    try {
      await api.download(`/people/${employee.id}/cv`, undefined, String(employee.cvFileName ?? 'cv.pdf'));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const fields: ResourceField[] = [
    { name: 'photoData', label: 'Passport photo', type: 'photo', clearable: true, span: 2 },
    { name: 'fullName', label: 'Full name', required: true, minLength: 2, maxLength: 150, span: 2 },
    { name: 'employeeNo', label: 'Employee number', hint: 'Leave blank to auto-generate.', maxLength: 30, clearable: true },
    { name: 'position', label: 'Position', maxLength: 120, clearable: true },
    { name: 'serviceId', label: 'Service line', type: 'select', options: lookups.services, placeholder: 'Unassigned', clearable: true },
    { name: 'userId', label: 'Linked user account', type: 'select', options: lookups.users, placeholder: 'No system login', clearable: true },
    { name: 'employmentStatus', label: 'Employment status', type: 'select', options: ['Active', 'On Leave', 'Contract', 'Inactive'].map((value) => ({ value, label: value })), defaultValue: 'Active' },
    { name: 'email', label: 'Email', type: 'email', maxLength: 190, clearable: true },
    { name: 'phone', label: 'Phone', maxLength: 50, clearable: true },
    { name: 'dateOfBirth', label: 'Date of birth', type: 'date', clearable: true },
    { name: 'nationalId', label: 'National ID', maxLength: 40, clearable: true },
    { name: 'address', label: 'Address', maxLength: 255, clearable: true, span: 2 },
    { name: 'emergencyContactName', label: 'Emergency contact', maxLength: 150, clearable: true },
    { name: 'emergencyContactPhone', label: 'Emergency contact phone', maxLength: 50, clearable: true },
    { name: 'hireDate', label: 'Hire date', type: 'date', clearable: true },
    { name: 'baseSalary', label: `Base salary (${lookups.currency})`, type: 'money', min: 0, max: 1_000_000_000_000, clearable: true },
    { name: 'nssfNumber', label: 'NSSF number', maxLength: 40, clearable: true },
    { name: 'tinNumber', label: 'TIN', maxLength: 40, clearable: true },
    { name: 'bankAccount', label: 'Bank account', maxLength: 80, clearable: true, span: 2 },
    { name: 'notes', label: 'Notes', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="People & payroll"
      title="Employees"
      subtitle="Confidential employee records. Only administrators can open this register."
      endpoint="/people"
      columns={[
        {
          key: 'fullName',
          header: 'Employee',
          render: (row: Row) => (
            <div>
              <strong>{row.fullName}</strong>
              <div className="sub-cell">
                {row.employeeNo} · {row.position ?? 'No position'}
              </div>
            </div>
          ),
        },
        { key: 'serviceName', header: 'Service', render: (row: Row) => row.serviceName ?? '—' },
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
        {
          key: 'cv',
          header: 'CV',
          render: (row: Row) => (row.hasCv ? <Badge tone="green">On file</Badge> : <span className="muted small">Not uploaded</span>),
        },
        { key: 'baseSalary', header: 'Base salary', align: 'right', render: (row: Row) => formatMoney(row.baseSalary) },
        { key: 'hireDate', header: 'Hired', render: (row: Row) => (row.hireDate ? formatDate(row.hireDate) : '—') },
        { key: 'linkedUsername', header: 'Login', render: (row: Row) => row.linkedUsername ?? <span className="muted">None</span> },
        { key: 'employmentStatus', header: 'Status', render: (row: Row) => <StatusBadge status={row.employmentStatus} /> },
      ]}
      fields={fields}
      filters={[
        { name: 'employmentStatus', label: 'Statuses', options: ['Active', 'On Leave', 'Contract', 'Inactive'].map((value) => ({ value, label: value })) },
        { name: 'serviceId', label: 'Service lines', options: lookups.services },
      ]}
      searchPlaceholder="Search employees, positions, numbers or contact details…"
      canCreate={isAdmin}
      canEdit={isAdmin}
      canDelete={isAdmin}
      createLabel="New employee"
      extraInvalidate={[['lookups', 'employees'], ['dashboard']]}
      transformCreate={(values) => ({ ...values, baseSalary: values.baseSalary ?? 0 })}
      rowActions={(row) => (
        <>
          {row.hasCv ? (
            <button type="button" className="icon-btn" title="Download CV" aria-label="Download CV" onClick={() => void downloadCv(row)}>
              <FileDown size={15} />
            </button>
          ) : null}
          <label className="icon-btn" title={row.hasCv ? 'Replace CV' : 'Upload CV'} aria-label={row.hasCv ? 'Replace CV' : 'Upload CV'}>
            <FileUp size={15} />
            <input
              type="file"
              accept=".pdf,.doc,.docx"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void uploadCv(row, file);
              }}
            />
          </label>
          {row.hasCv ? (
            <button type="button" className="icon-btn" title="Remove CV" aria-label="Remove CV" onClick={() => void removeCv(row)}>
              <FileX size={15} />
            </button>
          ) : null}
        </>
      )}
    />
  );
}
