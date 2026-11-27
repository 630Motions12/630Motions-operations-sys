import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { Row, TaskComment } from '../lib/types';
import { useToast } from './ToastProvider';
import { Button, EmptyState, ErrorState, Field, Modal, Spinner } from './ui';

export function TaskCommentsModal({ taskId, onClose }: { taskId: number | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const open = taskId !== null;

  useEffect(() => {
    if (open) {
      setMessage('');
      setFormError('');
    }
  }, [taskId, open]);

  const taskQuery = useQuery({
    queryKey: ['/tasks', taskId],
    queryFn: async () => (await api.get<Row>(`/tasks/${taskId}`)).data,
    enabled: open,
  });
  const commentsQuery = useQuery({
    queryKey: ['task-comments', taskId],
    queryFn: async () => (await api.get<TaskComment[]>(`/tasks/${taskId}/comments`)).data,
    enabled: open,
  });
  const createComment = useMutation({
    mutationFn: () => api.post<TaskComment>(`/tasks/${taskId}/comments`, { message }),
    onSuccess: async () => {
      setMessage('');
      setFormError('');
      toast.success('Comment added.');
      await queryClient.invalidateQueries({ queryKey: ['task-comments', taskId] });
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  const comments = commentsQuery.data ?? [];

  return (
    <Modal open={open} title={taskQuery.data?.title ?? 'Task comments'} subtitle="Internal discussion for the assigned team and managers." onClose={onClose}>
      {taskQuery.isLoading ? <Spinner /> : taskQuery.isError ? <ErrorState message={errorMessage(taskQuery.error)} /> : (
        <div className="collaboration-stack">
          {taskQuery.data?.description ? <p className="task-description">{String(taskQuery.data.description)}</p> : null}
          <form onSubmit={(event) => { event.preventDefault(); setFormError(''); createComment.mutate(); }}>
            <Field label="Add a comment" required>
              <textarea className="textarea" rows={3} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Progress, question or handover note" />
            </Field>
            {formError ? <p className="form-error">{formError}</p> : null}
            <Button variant="gold" type="submit" icon={<Send size={15} />} loading={createComment.isPending} disabled={!message.trim()}>Add comment</Button>
          </form>
          <section>
            <h3>Comments</h3>
            {commentsQuery.isLoading ? <Spinner /> : commentsQuery.isError ? <ErrorState message={errorMessage(commentsQuery.error)} /> : comments.length ? (
              <div className="comment-list">
                {comments.map((comment) => (
                  <article className="comment-item" key={comment.id}>
                    <div><strong>{comment.authorName}</strong><span>{formatDateTime(comment.createdAt)}</span></div>
                    <p>{comment.message}</p>
                  </article>
                ))}
              </div>
            ) : <EmptyState title="No comments yet" />}
          </section>
        </div>
      )}
    </Modal>
  );
}
