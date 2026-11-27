import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Send } from 'lucide-react';
import { errorMessage, publicRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { ProjectUpdate } from '../lib/types';
import { Badge, Button, ErrorState, Field, Spinner } from '../components/ui';

interface PublicProject {
  id: number;
  name: string;
  description: string | null;
  status: string;
  createdAt: string;
}

type PublicUpdate = Omit<ProjectUpdate, 'authorId' | 'projectId'>;

export default function PublicFeedbackPage() {
  const { token = '' } = useParams();
  const [submitterName, setSubmitterName] = useState('');
  const [submitterEmail, setSubmitterEmail] = useState('');
  const [category, setCategory] = useState('General');
  const [rating, setRating] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [sent, setSent] = useState(false);

  const projectQuery = useQuery({
    queryKey: ['public-project', token],
    queryFn: () => publicRequest<{ project: PublicProject }>(`/projects/${token}`),
    retry: false,
  });
  const updatesQuery = useQuery({
    queryKey: ['public-project-updates', token],
    queryFn: () => publicRequest<{ updates: PublicUpdate[] }>(`/projects/${token}/updates`),
    enabled: Boolean(projectQuery.data),
    retry: false,
  });
  const submitFeedback = useMutation({
    mutationFn: () => publicRequest<{ id: number; message: string }>(`/projects/${token}/feedback`, {
      method: 'POST',
      body: JSON.stringify({
        submitterName,
        submitterEmail,
        category,
        rating: rating || undefined,
        message,
      }),
    }),
    onSuccess: () => {
      setSent(true);
      setMessage('');
      setRating('');
      setFormError('');
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  const project = projectQuery.data?.project;
  const updates = updatesQuery.data?.updates ?? [];

  return (
    <div className="public-page">
      <header className="public-header">
        <Link to="/login" className="public-brand"><img src="/logo.png" alt="630 Motions" /></Link>
        <Link to="/login" className="public-login"><ArrowLeft size={15} /> Team sign in</Link>
      </header>
      <main className="public-main">
        {projectQuery.isLoading ? <div className="public-loading"><Spinner size={24} /></div> : projectQuery.isError ? (
          <div className="public-card"><ErrorState message={errorMessage(projectQuery.error)} /></div>
        ) : project ? (
          <>
            <section className="public-project-head">
              <div className="public-project-title"><Badge tone="gold">Client workspace</Badge><h1>{project.name}</h1>{project.description ? <p>{project.description}</p> : null}</div>
              <Badge tone={project.status === 'Completed' ? 'green' : 'blue'}>{project.status}</Badge>
            </section>
            <div className="public-grid">
              <section className="public-card public-updates">
                <h2>Latest updates</h2>
                {updatesQuery.isLoading ? <Spinner /> : updates.length ? (
                  <div className="update-feed">
                    {updates.map((update) => (
                      <article className="update-item" key={update.id}>
                        <div className="update-meta"><strong>{update.title}</strong><span>{update.authorName} · {formatDateTime(update.createdAt)}</span></div>
                        <p>{update.message}</p>
                      </article>
                    ))}
                  </div>
                ) : <p className="muted">No project updates have been shared yet.</p>}
              </section>
              <section className="public-card">
                <h2>Send feedback</h2>
                <p className="public-intro">Share a question, concern or suggestion with the project team.</p>
                {sent ? <div className="public-success"><strong>Thank you for your feedback.</strong><p>Your message has been sent to the team.</p></div> : null}
                <form onSubmit={(event) => { event.preventDefault(); setFormError(''); submitFeedback.mutate(); }}>
                  <Field label="Your name" required><input className="input" value={submitterName} maxLength={150} onChange={(event) => setSubmitterName(event.target.value)} /></Field>
                  <Field label="Email (optional)"><input className="input" type="email" value={submitterEmail} maxLength={190} onChange={(event) => setSubmitterEmail(event.target.value)} /></Field>
                  <div className="form-grid">
                    <Field label="Category">
                      <select className="select" value={category} onChange={(event) => setCategory(event.target.value)}>
                        {['General', 'Delivery', 'Quality', 'Communication', 'Other'].map((value) => <option key={value}>{value}</option>)}
                      </select>
                    </Field>
                    <Field label="Rating (optional)">
                      <select className="select" value={rating} onChange={(event) => setRating(event.target.value)}>
                        <option value="">No rating</option>
                        {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} / 5</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label="Your feedback" required><textarea className="textarea" rows={5} maxLength={5000} value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
                  {formError ? <p className="form-error">{formError}</p> : null}
                  <Button variant="gold" type="submit" icon={<Send size={16} />} loading={submitFeedback.isPending} disabled={!submitterName.trim() || !message.trim()}>Send feedback</Button>
                </form>
              </section>
            </div>
          </>
        ) : null}
      </main>
      <footer className="public-footer">630 Motions · Project collaboration</footer>
    </div>
  );
}
