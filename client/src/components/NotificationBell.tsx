import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { ApiResponse, AppNotification } from '../lib/types';
import { useToast } from './ToastProvider';
import { Button, EmptyState, Spinner } from './ui';

type NotificationResponse = ApiResponse<AppNotification[]> & { unreadCount: number };

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const query = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get<AppNotification[]>('/notifications')) as NotificationResponse,
    refetchInterval: 30_000,
  });
  const notifications = query.data?.data ?? [];
  const unread = query.data?.unreadCount ?? notifications.filter((item) => !item.readAt).length;

  const readOne = useMutation({
    mutationFn: (id: number) => api.post(`/notifications/${id}/read`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const readAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const openNotification = (item: AppNotification) => {
    if (!item.readAt) readOne.mutate(item.id);
    const id = Number(item.entityId);
    if (item.entityType === 'feedback') navigate(`/feedback?feedback=${id}`);
    else if (item.entityType === 'task') navigate(`/tasks?task=${id}`);
    else if (item.entityType === 'checklist') {
      const [staffId, week] = String(item.entityId).split(':');
      navigate(`/checklists?view=weekly&week=${encodeURIComponent(week ?? '')}&staff=${encodeURIComponent(staffId ?? '')}`);
    } else navigate(`/projects?project=${id}`);
    setOpen(false);
  };

  return (
    <div className="notification-wrap" ref={root}>
      <button type="button" className="icon-btn notification-button" aria-label="Notifications" onClick={() => setOpen((value) => !value)}>
        <Bell size={19} />
        {unread > 0 ? <span className="notification-count">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {open ? (
        <div className="notification-panel">
          <div className="notification-head">
            <div>
              <strong>Notifications</strong>
              <span>{unread ? `${unread} unread` : 'All caught up'}</span>
            </div>
            {unread ? (
              <Button variant="ghost" size="sm" icon={<CheckCheck size={14} />} loading={readAll.isPending} onClick={() => readAll.mutate()}>
                Mark all read
              </Button>
            ) : null}
          </div>
          <div className="notification-list">
            {query.isLoading ? (
              <div className="notification-empty"><Spinner size={18} /></div>
            ) : query.isError ? (
              <div className="notification-empty">{errorMessage(query.error)}</div>
            ) : notifications.length ? (
              notifications.map((item) => (
                <button type="button" key={item.id} className={`notification-item ${item.readAt ? '' : 'unread'}`} onClick={() => openNotification(item)}>
                  <span className="notification-dot" />
                  <span>
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small>{formatDateTime(item.createdAt)}</small>
                  </span>
                </button>
              ))
            ) : (
              <EmptyState title="No notifications yet" description="Task, client and weekly checklist updates will appear here." />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
