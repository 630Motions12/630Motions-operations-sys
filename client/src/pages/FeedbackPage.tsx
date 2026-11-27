import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { Feedback, FeedbackReply, FeedbackStatus, PageMeta, Row } from '../lib/types';
import { DataTable, type Column } from '../components/DataTable';
import { useLookups } from '../components/LookupContext';
import { useToast } from '../components/ToastProvider';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, Spinner } from '../components/ui';

const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: 'New',
  in_review: 'In review',
  resolved: 'Resolved',
};

type FeedbackRow = Feedback & Row;

export default function FeedbackPage() {
  const lookups = useLookups();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [projectId, setProjectId] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draftStatus, setDraftStatus] = useState<FeedbackStatus>('new');
  const [assignee, setAssignee] = useState('');
  const [reply, setReply] = useState('');
  const [replyError, setReplyError] = useState('');
  const feedbackParam = searchParams.get('feedback');

  useEffect(() => {
    const id = Number(feedbackParam);
    setSelectedId(feedbackParam && Number.isInteger(id) && id > 0 ? id : null);
  }, [feedbackParam]);

  const listQuery = useQuery({
    queryKey: ['/feedback', { page, search, status, projectId }],
    queryFn: async () => await api.get<FeedbackRow[]>('/feedback', {
      page,
      pageSize: 20,
      q: search || undefined,
      status: status || undefined,
      projectId: projectId || undefined,
    }),
  });
  const detailQuery = useQuery({
    queryKey: ['feedback-detail', selectedId],
    queryFn: async () => (await api.get<{ feedback: Feedback; replies: FeedbackReply[] }>(`/feedback/${selectedId}`)).data,
    enabled: selectedId !== null,
  });

  useEffect(() => {
    const feedback = detailQuery.data?.feedback;
    if (!feedback) return;
    setDraftStatus(feedback.status);
    setAssignee(feedback.assignedToUserId ? String(feedback.assignedToUserId) : '');
    setReply('');
    setReplyError('');
  }, [detailQuery.data]);

  const updateFeedback = useMutation({
    mutationFn: () => api.patch(`/feedback/${selectedId}`, { status: draftStatus, assignedToUserId: assignee ? Number(assignee) : null }),
    onSuccess: async () => {
      toast.success('Feedback updated.');
      await queryClient.invalidateQueries({ queryKey: ['/feedback'] });
      await queryClient.invalidateQueries({ queryKey: ['feedback-detail', selectedId] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const addReply = useMutation({
    mutationFn: () => api.post<FeedbackReply>(`/feedback/${selectedId}/replies`, { message: reply }),
    onSuccess: async () => {
      setReply('');
      setReplyError('');
      toast.success('Internal reply added.');
      await queryClient.invalidateQueries({ queryKey: ['feedback-detail', selectedId] });
    },
    onError: (error) => setReplyError(errorMessage(error)),
  });

  const openFeedback = (id: number) => {
    setSelectedId(id);
    const next = new URLSearchParams(searchParams);
    next.set('feedback', String(id));
    setSearchParams(next, { replace: true });
  };
  const closeFeedback = () => {
    setSelectedId(null);
    const next = new URLSearchParams(searchParams);
    next.delete('feedback');
    setSearchParams(next, { replace: true });
  };

  const columns: Column<FeedbackRow>[] = [
    {
      key: 'submitterName',
      header: 'Client',
      render: (row) => (
        <div><strong>{row.submitterName}</strong><div className="sub-cell">{row.submitterEmail ?? 'No email provided'}</div></div>
      ),
    },
    { key: 'projectName', header: 'Project' },
    { key: 'category', header: 'Category', render: (row) => <Badge tone="slate">{row.category}</Badge> },
    { key: 'rating', header: 'Rating', render: (row) => row.rating ? `${row.rating}/5` : '—' },
    { key: 'message', header: 'Feedback', render: (row) => <span className="feedback-preview">{row.message}</span> },
    { key: 'status', header: 'Status', render: (row) => <Badge tone={row.status === 'resolved' ? 'green' : row.status === 'in_review' ? 'amber' : 'blue'}>{STATUS_LABELS[row.status]}</Badge> },
    { key: 'createdAt', header: 'Received', render: (row) => formatDateTime(row.createdAt) },
  ];
  const feedback = detailQuery.data?.feedback;
  const replies = detailQuery.data?.replies ?? [];

  return (
    <div>
      <PageHeader eyebrow="Client collaboration" title="Client feedback" subtitle="Review feedback, assign follow-up and keep internal notes." />
      <div className="toolbar">
        <input className="input feedback-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search feedback or clients" />
        <select className="select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select className="select" value={projectId} onChange={(event) => { setProjectId(event.target.value); setPage(1); }}>
          <option value="">All projects</option>
          {lookups.projects.map((project) => <option key={project.value} value={project.value}>{project.label}</option>)}
        </select>
      </div>
      <Card>
        {listQuery.isError ? <ErrorState message={errorMessage(listQuery.error)} onRetry={() => void listQuery.refetch()} /> : (
          <DataTable
            columns={columns}
            rows={listQuery.data?.data ?? []}
            loading={listQuery.isFetching}
            onRowClick={(row) => openFeedback(Number(row.id))}
            emptyTitle="No client feedback yet"
            emptyDescription="Feedback submitted through project links will appear here."
          />
        )}
        <Pagination meta={listQuery.data?.meta as PageMeta | undefined} onPage={setPage} />
      </Card>

      <Modal open={selectedId !== null} wide title="Feedback details" subtitle={feedback ? `${feedback.projectName} · ${formatDateTime(feedback.createdAt)}` : undefined} onClose={closeFeedback}>
        {detailQuery.isLoading ? <Spinner /> : detailQuery.isError ? <ErrorState message={errorMessage(detailQuery.error)} /> : feedback ? (
          <div className="collaboration-stack">
            <section className="feedback-message-card">
              <div className="feedback-person"><strong>{feedback.submitterName}</strong><span>{feedback.submitterEmail ?? 'No email provided'}</span></div>
              <p>{feedback.message}</p>
              <div className="button-row"><Badge tone="slate">{feedback.category}</Badge>{feedback.rating ? <Badge tone="gold">Rating {feedback.rating}/5</Badge> : null}</div>
            </section>
            <section className="collaboration-section">
              <h3>Triage</h3>
              <div className="form-grid">
                <Field label="Status">
                  <select className="select" value={draftStatus} onChange={(event) => setDraftStatus(event.target.value as FeedbackStatus)}>
                    {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </Field>
                <Field label="Assigned to">
                  <select className="select" value={assignee} onChange={(event) => setAssignee(event.target.value)}>
                    <option value="">Unassigned</option>
                    {lookups.managerUsers.map((user) => <option key={user.value} value={user.value}>{user.label}</option>)}
                  </select>
                </Field>
              </div>
              <Button variant="gold" loading={updateFeedback.isPending} onClick={() => updateFeedback.mutate()}>Save triage</Button>
            </section>
            <section className="collaboration-section">
              <h3>Internal replies</h3>
              <form onSubmit={(event) => { event.preventDefault(); setReplyError(''); addReply.mutate(); }}>
                <Field label="Add a reply" required>
                  <textarea className="textarea" rows={3} maxLength={5000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Internal note or follow-up" />
                </Field>
                {replyError ? <p className="form-error">{replyError}</p> : null}
                <Button variant="gold" type="submit" icon={<Send size={15} />} loading={addReply.isPending} disabled={!reply.trim()}>Add reply</Button>
              </form>
              {replies.length ? (
                <div className="comment-list">
                  {replies.map((item) => (
                    <article className="comment-item" key={item.id}><div><strong>{item.authorName}</strong><span>{formatDateTime(item.createdAt)}</span></div><p>{item.message}</p></article>
                  ))}
                </div>
              ) : <EmptyState title="No internal replies yet" />}
            </section>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
