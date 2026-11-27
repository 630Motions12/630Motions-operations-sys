import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { ClientLink, ProjectUpdate, Row } from '../lib/types';
import { useToast } from './ToastProvider';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Field, Modal, Spinner } from './ui';

export function ProjectUpdatesModal({ projectId, onClose }: { projectId: number | null; onClose: () => void }) {
  const { user, isManager } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [generatedLink, setGeneratedLink] = useState<ClientLink | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [deleting, setDeleting] = useState<ProjectUpdate | null>(null);
  const open = projectId !== null;

  useEffect(() => {
    if (open) {
      setTitle('');
      setMessage('');
      setFormError('');
      setGeneratedLink(null);
    }
  }, [projectId, open]);

  const projectQuery = useQuery({
    queryKey: ['/projects', projectId],
    queryFn: async () => (await api.get<Row>(`/projects/${projectId}`)).data,
    enabled: open,
  });
  const updatesQuery = useQuery({
    queryKey: ['project-updates', projectId],
    queryFn: async () => (await api.get<ProjectUpdate[]>(`/projects/${projectId}/updates`)).data,
    enabled: open,
  });
  const linkQuery = useQuery({
    queryKey: ['project-link', projectId],
    queryFn: async () => (await api.get<ClientLink>(`/projects/${projectId}/client-link`)).data,
    enabled: open && isManager,
  });

  const createUpdate = useMutation({
    mutationFn: () => api.post<ProjectUpdate>(`/projects/${projectId}/updates`, { title, message }),
    onSuccess: async () => {
      setTitle('');
      setMessage('');
      setFormError('');
      toast.success('Update shared with the client.');
      await queryClient.invalidateQueries({ queryKey: ['project-updates', projectId] });
    },
    onError: (error) => setFormError(errorMessage(error)),
  });
  const deleteUpdate = useMutation({
    mutationFn: (updateId: number) => api.delete(`/projects/${projectId}/updates/${updateId}`),
    onSuccess: async () => {
      setDeleting(null);
      toast.success('Update deleted.');
      await queryClient.invalidateQueries({ queryKey: ['project-updates', projectId] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const rotateLink = useMutation({
    mutationFn: () => api.post<ClientLink>(`/projects/${projectId}/client-link`),
    onSuccess: async (response) => {
      setGeneratedLink(response.data);
      setConfirmRotate(false);
      toast.success('Client link created. Copy it now.');
      await queryClient.invalidateQueries({ queryKey: ['project-link', projectId] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const revokeLink = useMutation({
    mutationFn: () => api.delete(`/projects/${projectId}/client-link`),
    onSuccess: async () => {
      setGeneratedLink(null);
      setConfirmRevoke(false);
      toast.success('Client link revoked.');
      await queryClient.invalidateQueries({ queryKey: ['project-link', projectId] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const copyLink = async () => {
    if (!generatedLink?.path) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${generatedLink.path}`);
      toast.success('Client link copied.');
    } catch {
      toast.error('Could not copy automatically. Select the link and copy it.');
    }
  };

  const updates = updatesQuery.data ?? [];
  const link = generatedLink ?? linkQuery.data;

  return (
    <>
      <Modal
        open={open}
        wide
        title={projectQuery.data?.name ?? 'Project collaboration'}
        subtitle="Share progress with the client and manage the public feedback link."
        onClose={onClose}
      >
        {projectQuery.isLoading ? <Spinner /> : projectQuery.isError ? <ErrorState message={errorMessage(projectQuery.error)} /> : (
          <div className="collaboration-stack">
            {isManager ? (
              <section className="collaboration-section">
                <div className="section-title-row">
                  <div><h3>Client feedback link</h3><p>Anyone with this link can view updates and send feedback.</p></div>
                  {link?.enabled ? <Badge tone="green">Active</Badge> : <Badge>Not created</Badge>}
                </div>
                {generatedLink?.path ? (
                  <div className="copy-field">
                    <input className="input" readOnly value={`${window.location.origin}${generatedLink.path}`} onFocus={(event) => event.target.select()} />
                    <Button variant="ghost" icon={<Copy size={15} />} onClick={() => void copyLink()}>Copy</Button>
                  </div>
                ) : null}
                <div className="button-row">
                  <Button variant="gold" icon={<Link2 size={15} />} loading={rotateLink.isPending} onClick={() => link?.enabled ? setConfirmRotate(true) : rotateLink.mutate()}>
                    {link?.enabled ? 'Rotate link' : 'Create link'}
                  </Button>
                  {link?.enabled ? <Button variant="danger" loading={revokeLink.isPending} onClick={() => setConfirmRevoke(true)}>Revoke</Button> : null}
                </div>
              </section>
            ) : null}

            <section className="collaboration-section">
              <div className="section-title-row"><div><h3>Share an update</h3><p>Published updates are visible on the client link immediately.</p></div></div>
              <form onSubmit={(event) => { event.preventDefault(); setFormError(''); createUpdate.mutate(); }}>
                <Field label="Update title" required>
                  <input className="input" value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="Short summary" />
                </Field>
                <Field label="Details" required>
                  <textarea className="textarea" rows={4} value={message} maxLength={5000} onChange={(event) => setMessage(event.target.value)} placeholder="What changed and what should the client know?" />
                </Field>
                {formError ? <p className="form-error">{formError}</p> : null}
                <Button variant="gold" type="submit" icon={<Send size={15} />} loading={createUpdate.isPending} disabled={!title.trim() || !message.trim()}>
                  Share with client
                </Button>
              </form>
            </section>

            <section className="collaboration-section">
              <div className="section-title-row"><div><h3>Published updates</h3><p>{updates.length ? `${updates.length} update${updates.length === 1 ? '' : 's'}` : 'No updates shared yet.'}</p></div></div>
              {updatesQuery.isLoading ? <Spinner /> : updatesQuery.isError ? <ErrorState message={errorMessage(updatesQuery.error)} /> : updates.length ? (
                <div className="update-feed">
                  {updates.map((update) => (
                    <article className="update-item" key={update.id}>
                      <div className="update-meta"><strong>{update.title}</strong><span>{update.authorName} · {formatDateTime(update.createdAt)}</span></div>
                      <p>{update.message}</p>
                      {isManager || Number(update.authorId) === user?.id ? (
                        <button type="button" className="icon-btn danger-icon" aria-label="Delete update" onClick={() => setDeleting(update)}><Trash2 size={15} /></button>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : <EmptyState title="No client updates yet" />}
            </section>
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={confirmRotate}
        title="Rotate client link?"
        message="The current link will stop working immediately. Create and share the new link with your client."
        confirmLabel="Rotate link"
        tone="gold"
        busy={rotateLink.isPending}
        onCancel={() => setConfirmRotate(false)}
        onConfirm={() => rotateLink.mutate()}
      />
      <ConfirmDialog
        open={confirmRevoke}
        title="Revoke client link?"
        message="Clients will no longer be able to view updates or submit feedback through this link."
        confirmLabel="Revoke link"
        busy={revokeLink.isPending}
        onCancel={() => setConfirmRevoke(false)}
        onConfirm={() => revokeLink.mutate()}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete client update?"
        message="This update will be removed from the client page immediately."
        confirmLabel="Delete update"
        busy={deleteUpdate.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && deleteUpdate.mutate(deleting.id)}
      />
    </>
  );
}
