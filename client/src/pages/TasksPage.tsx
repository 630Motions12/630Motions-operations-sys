import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, MessageSquare } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { formatDate, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { ResourcePage, type ResourceField } from '../components/ResourcePage';
import { Badge, StatusBadge } from '../components/ui';
import { TaskCommentsModal } from '../components/TaskCommentsModal';

function QuickStatus({ row }: { row: Row }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: async (status: string) => {
      await api.patch(`/tasks/${row.id}`, { status });
    },
    onSuccess: async () => {
      toast.success('Task status updated.');
      await queryClient.invalidateQueries({ queryKey: ['/tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <select
      className="select"
      style={{ width: 132, height: 32, fontSize: 12 }}
      value={String(row.status)}
      disabled={mutation.isPending}
      onChange={(event) => mutation.mutate(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      aria-label="Update task status"
    >
      {['Pending', 'In Progress', 'Completed', 'Blocked'].map((status) => (
        <option key={status} value={status}>
          {status}
        </option>
      ))}
    </select>
  );
}

export default function TasksPage() {
  const { isManager, isAdmin, user } = useAuth();
  const lookups = useLookups();
  const today = todayISO();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const taskParam = searchParams.get('task');

  useEffect(() => {
    const id = Number(taskParam);
    setSelectedTaskId(taskParam && Number.isInteger(id) && id > 0 ? id : null);
  }, [taskParam]);

  const closeComments = () => {
    setSelectedTaskId(null);
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    setSearchParams(next, { replace: true });
  };

  const fields: ResourceField[] = [
    { name: 'title', label: 'Task title', required: true, minLength: 2, maxLength: 190, span: 2 },
    { name: 'description', label: 'Description', type: 'textarea', maxLength: 4000, clearable: true, span: 2 },
    { name: 'assigneeUserId', label: 'Assignee', type: 'select', options: lookups.taskAssignees, placeholder: 'Unassigned', clearable: true },
    { name: 'projectId', label: 'Project', type: 'select', options: lookups.projects, placeholder: 'No project', clearable: true },
    { name: 'serviceId', label: 'Service line', type: 'select', options: lookups.services, placeholder: 'General', clearable: true },
    { name: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Medium', 'High', 'Critical'].map((value) => ({ value, label: value })), defaultValue: 'Medium' },
    { name: 'status', label: 'Status', type: 'select', options: ['Pending', 'In Progress', 'Completed', 'Blocked'].map((value) => ({ value, label: value })), defaultValue: 'Pending' },
    { name: 'dueDate', label: 'Due date', type: 'date', clearable: true },
  ];

  return (
    <>
      <ResourcePage
      eyebrow="Daily operations"
      title="Tasks"
      subtitle="Assign work across service teams, track due dates and unblock the pipeline."
      endpoint="/tasks"
      columns={[
        {
          key: 'title',
          header: 'Task',
          render: (row) => (
            <div>
              <strong>{row.title}</strong>
              <div className="sub-cell">{row.projectName ?? 'No project'} · {row.serviceName ?? 'General'}</div>
            </div>
          ),
        },
        { key: 'assigneeName', header: 'Assignee', render: (row) => row.assigneeName ?? <span className="muted">Unassigned</span> },
        { key: 'priority', header: 'Priority', render: (row) => <Badge tone={row.priority === 'Critical' ? 'red' : row.priority === 'High' ? 'amber' : row.priority === 'Low' ? 'slate' : 'blue'}>{row.priority}</Badge> },
        { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
        {
          key: 'dueDate',
          header: 'Due',
          render: (row) =>
            row.dueDate ? (
              <span className={row.status !== 'Completed' && String(row.dueDate).slice(0, 10) < today ? 'badge badge-red' : undefined}>
                {row.status !== 'Completed' && String(row.dueDate).slice(0, 10) < today ? <AlertTriangle size={12} style={{ marginRight: 4, display: 'inline', verticalAlign: -2 }} /> : null}
                {formatDate(row.dueDate)}
              </span>
            ) : (
              <span className="muted">—</span>
            ),
        },
      ]}
      fields={fields}
      filters={[
        { name: 'status', label: 'Statuses', options: ['Pending', 'In Progress', 'Completed', 'Blocked'].map((value) => ({ value, label: value })) },
        { name: 'priority', label: 'Priorities', options: ['Low', 'Medium', 'High', 'Critical'].map((value) => ({ value, label: value })) },
        { name: 'assigneeUserId', label: 'Assignees', options: lookups.taskAssignees },
        { name: 'projectId', label: 'Projects', options: lookups.projects },
      ]}
      searchPlaceholder="Search tasks, descriptions or assignees…"
      canCreate={isManager}
      canEdit={isManager}
      canDelete={isAdmin}
      createLabel="New task"
      defaultSort="due_date"
      extraInvalidate={[['dashboard']]}
      rowActions={(row) =>
        !isManager && Number(row.assigneeUserId) !== user?.id ? null : (
          <>
            <button type="button" className="icon-btn" title="Comments" aria-label="Comments" onClick={() => setSelectedTaskId(Number(row.id))}>
              <MessageSquare size={15} />
            </button>
            <QuickStatus row={row} />
          </>
        )
      }
      />
      <TaskCommentsModal taskId={selectedTaskId} onClose={closeComments} />
    </>
  );
}
