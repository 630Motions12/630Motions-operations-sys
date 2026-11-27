import { formatDate, formatTime, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { StatusBadge } from '../components/ui';

export default function AttendancePage() {
  const { isManager, user } = useAuth();
  const lookups = useLookups();

  const fields: ResourceField[] = [
    ...(isManager ? ([{ name: 'employeeId', label: 'Employee', type: 'select', options: lookups.employees, required: true }] as ResourceField[]) : []),
    { name: 'date', label: 'Date', type: 'date', required: true, defaultValue: todayISO() },
    { name: 'status', label: 'Status', type: 'select', options: ['Present', 'Late', 'Absent', 'Remote'].map((value) => ({ value, label: value })), defaultValue: 'Present' },
    { name: 'checkIn', label: 'Check-in time', type: 'time', clearable: true },
    { name: 'checkOut', label: 'Check-out time', type: 'time', clearable: true },
    { name: 'notes', label: 'Notes', type: 'textarea', maxLength: 500, clearable: true, span: 2 },
  ];

  return (
    <ResourcePage
      eyebrow="People & payroll"
      title="Attendance"
      subtitle={isManager ? 'Record daily attendance for every employee, with one record per person per day.' : 'Record your own attendance; managers can see team-wide records.'}
      endpoint="/attendance"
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
        { key: 'attendanceDate', header: 'Date', render: (row: Row) => formatDate(row.attendanceDate) },
        { key: 'status', header: 'Status', render: (row: Row) => <StatusBadge status={row.status} /> },
        {
          key: 'hours',
          header: 'Check-in / out',
          render: (row: Row) => (
            <div>
              {formatTime(row.checkIn)} → {formatTime(row.checkOut)}
              <div className="sub-cell">{row.checkIn && row.checkOut ? 'Logged' : 'Incomplete'}</div>
            </div>
          ),
        },
        { key: 'notes', header: 'Notes', render: (row: Row) => row.notes ?? <span className="muted">—</span> },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Present', 'Late', 'Absent', 'Remote'].map((value) => ({ value, label: value })) },
        ...(isManager ? [{ name: 'employeeId', label: 'Employees', options: lookups.employees }] : []),
      ]}
      searchPlaceholder={isManager ? 'Search employees…' : 'Search your records…'}
      canCreate
      canEdit={(row) => isManager || Number(row.userId) === user?.id}
      canDelete={isManager}
      createLabel="Record attendance"
      dateFilter
      defaultSort="attendance_date"
      extraInvalidate={[['dashboard']]}
      emptyTitle="No attendance recorded"
      emptyDescription="Attendance records appear here once submitted for a working day."
    />
  );
}
