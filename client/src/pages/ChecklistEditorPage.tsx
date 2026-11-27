import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  CircleAlert,
  Lock,
  Printer,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatDateTime, formatWeekRange, percent, startOfWeekISO, todayISO } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Loader,
  PageHeader,
  StatusBadge,
} from '../components/ui';

interface TemplateSection {
  id: number;
  number: string;
  name: string;
  isFinance: boolean;
  order: number;
  items: { id: string; text: string; order: number }[];
}

interface TemplateService {
  id: string;
  name: string;
  description: string | null;
  accent: string;
  sections: TemplateSection[];
}

interface Template {
  services: TemplateService[];
  briefing: { id: string; label: string; placeholder?: string }[];
  metrics: { id: string; label: string; hint?: string }[];
  currency: string;
}

interface Submission {
  id: number;
  serviceId: string;
  serviceName: string;
  reportType: 'daily' | 'weekly';
  date: string | null;
  weekStart: string;
  weekEnd: string;
  status: 'draft' | 'submitted';
  preparedBy: number | null;
  preparedName: string;
  preparedRole: string;
  briefing: Record<string, string>;
  metrics: Record<string, string | number>;
  notes: string;
  progress: number;
  financeProgress: number;
  submittedAt: string | null;
  updatedAt: string;
  responses: { itemId: string; isDone: boolean; isNa: boolean; note: string }[];
}

type ResponseState = Record<string, { isDone: boolean; isNa: boolean; note: string }>;

export default function ChecklistEditorPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user, isManager, isAdmin } = useAuth();
  const lookups = useLookups();

  const templateQuery = useQuery({
    queryKey: ['checklist-template'],
    queryFn: async () => (await api.get<Template>('/checklists/template')).data,
  });

  const submissionQuery = useQuery({
    queryKey: ['checklist', id],
    enabled: Boolean(id),
    queryFn: async () => (await api.get<Submission>(`/checklists/${id}`)).data,
  });

  const [initialized, setInitialized] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [reportType, setReportType] = useState<'daily' | 'weekly'>('daily');
  const [date, setDate] = useState(todayISO());
  const [week, setWeek] = useState(startOfWeekISO());
  const [briefing, setBriefing] = useState<Record<string, string>>({});
  const [metrics, setMetrics] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [responses, setResponses] = useState<ResponseState>({});
  const [currentStatus, setCurrentStatus] = useState<'draft' | 'submitted'>('draft');
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [formError, setFormError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const template = templateQuery.data;
  const submission = id ? submissionQuery.data : undefined;

  const accessibleServices = useMemo(() => {
    const services = template?.services ?? [];
    if (isManager) return services;
    return services.filter((service) => user?.serviceIds.includes(service.id));
  }, [template, isManager, user?.serviceIds]);

  useEffect(() => {
    if (!template || (id && !submission)) return;
    const key = `${id ?? 'new'}:${searchParams.get('service') ?? ''}:${searchParams.get('date') ?? ''}:${searchParams.get('week') ?? ''}`;
    if (initialized === key) return;

    const services = isManager ? template.services : template.services.filter((service) => user?.serviceIds.includes(service.id));
    const targetServiceId = submission?.serviceId ?? searchParams.get('service') ?? services[0]?.id ?? '';
    const targetService = template.services.find((service) => service.id === targetServiceId);
    const targetReportType = submission?.reportType ?? 'daily';
    const targetDate = submission?.date ?? searchParams.get('date') ?? searchParams.get('week') ?? todayISO();
    const targetWeek = submission?.weekStart ?? startOfWeekISO(targetDate);

    const nextResponses: ResponseState = {};
    for (const service of template.services) {
      for (const section of service.sections) {
        for (const item of section.items) nextResponses[item.id] = { isDone: false, isNa: false, note: '' };
      }
    }
    for (const response of submission?.responses ?? []) {
      nextResponses[response.itemId] = { isDone: response.isDone, isNa: response.isNa, note: response.note };
    }

    const nextBriefing: Record<string, string> = {};
    for (const prompt of template.briefing) nextBriefing[prompt.id] = String(submission?.briefing?.[prompt.id] ?? '');
    const nextMetrics: Record<string, string> = {};
    for (const metric of template.metrics) {
      const value = submission?.metrics?.[metric.id];
      nextMetrics[metric.id] = value === undefined || value === null ? '' : String(value);
    }

    setServiceId(targetService ? targetService.id : '');
    setReportType(targetReportType);
    setDate(targetDate);
    setWeek(targetWeek);
    setBriefing(nextBriefing);
    setMetrics(nextMetrics);
    setNotes(submission?.notes ?? '');
    setResponses(nextResponses);
    setCurrentStatus(submission?.status ?? 'draft');
    setCollapsed(new Set());
    setFormError('');
    setInitialized(key);
  }, [template, submission, id, searchParams, initialized, isManager, user?.serviceIds]);

  const service = template?.services.find((entry) => entry.id === serviceId);
  const allItems = useMemo(() => (service ? service.sections.flatMap((section) => section.items.map((item) => ({ ...item, isFinance: section.isFinance }))) : []), [service]);
  const completedItems = allItems.filter((item) => responses[item.id]?.isDone || responses[item.id]?.isNa);
  const financeItems = allItems.filter((item) => item.isFinance);
  const financeDone = financeItems.filter((item) => responses[item.id]?.isDone || responses[item.id]?.isNa);
  const progress = allItems.length ? Math.round((completedItems.length / allItems.length) * 100) : 0;
  const financeProgress = financeItems.length ? Math.round((financeDone.length / financeItems.length) * 100) : 100;

  const readOnly = currentStatus === 'submitted' && !isManager;

  const saveMutation = useMutation({
    mutationFn: async (status: 'draft' | 'submitted') => {
      if (!service) throw new Error('Select a service team.');
      if (status === 'submitted' && financeDone.length !== financeItems.length) {
        throw new Error(`Finance & Administration checks must be completed or marked N/A before submission (${financeItems.length - financeDone.length} outstanding).`);
      }
      const payload = {
        serviceId: service.id,
        reportType,
        date: reportType === 'daily' ? date : undefined,
        weekStart: reportType === 'daily' ? startOfWeekISO(date) : week,
        status,
        briefing,
        metrics: Object.fromEntries(Object.entries(metrics).map(([key, value]) => [key, value === '' ? 0 : Number(value)])),
        notes,
        responses: allItems.map((item) => ({
          itemId: item.id,
          isDone: Boolean(responses[item.id]?.isDone),
          isNa: Boolean(responses[item.id]?.isNa),
          note: responses[item.id]?.note ?? '',
        })),
      };
      if (id) {
        const response = await api.patch<Submission>(`/checklists/${id}`, { ...payload, status });
        return response.data;
      }
      const response = await api.post<Submission>('/checklists', payload);
      return response.data;
    },
    onSuccess: async (saved) => {
      setCurrentStatus(saved.status);
      setFormError('');
      toast.success(saved.status === 'submitted' ? 'Checklist submitted and locked for staff.' : 'Draft saved.');
      await queryClient.invalidateQueries({ queryKey: ['checklists'] });
      await queryClient.invalidateQueries({ queryKey: ['weekly-checklists'] });
      await queryClient.invalidateQueries({ queryKey: ['checklist', String(saved.id)] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (saved.status === 'submitted') await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      if (!id) navigate(`/checklists/${saved.id}`, { replace: true });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!id) return;
      await api.delete(`/checklists/${id}`);
    },
    onSuccess: async () => {
      toast.success('Checklist deleted.');
      await queryClient.invalidateQueries({ queryKey: ['checklists'] });
      await queryClient.invalidateQueries({ queryKey: ['weekly-checklists'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate('/checklists', { replace: true });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (templateQuery.isLoading || (id && submissionQuery.isLoading)) {
    return <Loader label="Opening checklist…" />;
  }
  if (templateQuery.isError) return <ErrorState message={errorMessage(templateQuery.error)} onRetry={() => void templateQuery.refetch()} />;
  if (id && submissionQuery.isError) return <ErrorState message={errorMessage(submissionQuery.error)} onRetry={() => void submissionQuery.refetch()} />;
  if (!template) return <ErrorState message="The checklist template could not be loaded." />;
  if (!initialized) return <Loader label="Preparing checklist…" />;

  if (!service) {
    return (
      <div>
        <PageHeader eyebrow="Daily operations" title="Daily checklist" />
        <Card>
          <EmptyState
            icon={<ClipboardList size={22} />}
            title="No service team selected"
            description="You are not assigned to a service team. Ask an administrator to assign one, or pick a team if you manage operations."
            action={
              <Link to="/checklists">
                <Button variant="ghost" size="sm" icon={<ChevronLeft size={14} />}>
                  Back to checklists
                </Button>
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const toggleSection = (sectionId: number) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  const handleServiceChange = (nextServiceId: string) => {
    const nextService = template.services.find((entry) => entry.id === nextServiceId);
    if (!nextService) return;
    const nextResponses: ResponseState = {};
    for (const entry of template.services) {
      for (const section of entry.sections) {
        for (const item of section.items) nextResponses[item.id] = { isDone: false, isNa: false, note: '' };
      }
    }
    setResponses(nextResponses);
    setServiceId(nextServiceId);
    setFormError('');
  };

  const updateResponse = (itemId: string, patch: Partial<ResponseState[string]>) => {
    setResponses((current) => ({
      ...current,
      [itemId]: { isDone: current[itemId]?.isDone ?? false, isNa: current[itemId]?.isNa ?? false, note: current[itemId]?.note ?? '', ...patch },
    }));
  };

  const statusBadge = <StatusBadge status={currentStatus === 'submitted' ? 'Submitted' : 'Draft'} />;

  return (
    <div>
      <PageHeader
        eyebrow={service.name}
        title={reportType === 'daily' ? `Daily checklist · ${formatDate(date)}` : `Weekly checklist · ${formatWeekRange(week)}`}
        subtitle={`Prepared by ${submission?.preparedName ?? user?.fullName ?? ''}${submission?.submittedAt ? ` · submitted ${formatDateTime(submission.submittedAt)}` : ''}`}
        actions={
          <>
            <Link to="/checklists">
              <Button variant="ghost" icon={<ChevronLeft size={15} />}>
                All checklists
              </Button>
            </Link>
            {id ? (
              <Link to={`/print/checklist/${id}`} target="_blank" rel="noreferrer">
                <Button variant="ghost" icon={<Printer size={15} />}>
                  Print / PDF
                </Button>
              </Link>
            ) : null}
            {readOnly ? (
              <Badge tone="green">
                <Lock size={12} style={{ marginRight: 4, display: 'inline', verticalAlign: -2 }} /> Locked after submission
              </Badge>
            ) : (
              statusBadge
            )}
          </>
        }
      />

      <div className="checklist-hero">
        <div className="copy">
          <span className="eyebrow">Controls and reporting</span>
          <h2>{service.name}</h2>
          <p>{service.description ?? (reportType === 'daily' ? 'Complete the daily controls and submit your report at the end of the working day.' : 'Complete every control item and submit the weekly service report.')}</p>
        </div>
        <div className="checklist-progress">
          <div className="progress-orb">
            <svg viewBox="0 0 74 74" aria-hidden>
              <circle className="track" cx="37" cy="37" r="30" />
              <circle
                className="value"
                cx="37"
                cy="37"
                r="30"
                strokeDasharray={2 * Math.PI * 30}
                strokeDashoffset={2 * Math.PI * 30 - (progress / 100) * 2 * Math.PI * 30}
              />
            </svg>
            <strong>{percent(progress)}%</strong>
          </div>
          <div>
            <strong>
              {completedItems.length}/{allItems.length} items
            </strong>
            <p className="muted small">
              Finance {financeDone.length}/{financeItems.length} · {percent(financeProgress)}%
            </p>
          </div>
        </div>
      </div>

      <div className="checklist-controls">
        <Field label="Service team">
          <select className="select" value={serviceId} disabled={Boolean(id) || readOnly} onChange={(event) => handleServiceChange(event.target.value)}>
            {accessibleServices.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={reportType === 'daily' ? 'Checklist date' : 'Week starting'}>
          <input
            className="input"
            type="date"
            value={reportType === 'daily' ? date : week}
            max={reportType === 'daily' ? todayISO() : undefined}
            disabled={Boolean(id) || readOnly}
            onChange={(event) => {
              if (reportType === 'daily') {
                setDate(event.target.value);
                setWeek(startOfWeekISO(event.target.value));
              } else {
                setWeek(startOfWeekISO(event.target.value));
              }
            }}
          />
        </Field>
        <Field label="Prepared by">
          <input className="input is-readonly" value={submission?.preparedName ?? user?.fullName ?? ''} readOnly />
        </Field>
        <Field label="Status">
          <div style={{ display: 'flex', alignItems: 'center', height: 42 }}>{statusBadge}</div>
        </Field>
      </div>

      <div className="checklist-layout">
        <div>
          <Card className="brief-card">
            <div className="card-head">
              <div>
                <h3>Team briefing</h3>
                <p>Answer each prompt so the {reportType === 'daily' ? 'day' : 'week'}&apos;s work, blockers and client expectations are on record.</p>
              </div>
            </div>
            <div className="brief-grid">
              {template.briefing.map((prompt) => (
                <Field key={prompt.id} label={prompt.label}>
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder={prompt.placeholder}
                    value={briefing[prompt.id] ?? ''}
                    disabled={readOnly}
                    onChange={(event) => setBriefing((current) => ({ ...current, [prompt.id]: event.target.value }))}
                  />
                </Field>
              ))}
            </div>
          </Card>

          <Card className="brief-card">
            <div className="card-head">
              <div>
                <h3>{reportType === 'daily' ? 'Daily metrics' : 'Weekly metrics'}</h3>
                <p>Commercial numbers in {template.currency}. Use zero where nothing applies.</p>
              </div>
            </div>
            <div className="metrics-grid">
              {template.metrics.map((metric) => (
                <Field key={metric.id} label={metric.label} hint={metric.hint}>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="0"
                    value={metrics[metric.id] ?? ''}
                    disabled={readOnly}
                    onChange={(event) => setMetrics((current) => ({ ...current, [metric.id]: event.target.value }))}
                  />
                </Field>
              ))}
            </div>
          </Card>

          {service.sections.map((section) => {
            const isCollapsed = collapsed.has(section.id);
            const sectionDone = section.items.filter((item) => responses[item.id]?.isDone || responses[item.id]?.isNa).length;
            return (
              <section className={`checklist-section ${isCollapsed ? 'collapsed' : ''}`} key={section.id} id={`section-${section.id}`}>
                <div className="section-head">
                  <div className="title">
                    <span className="number">{section.number}</span>
                    <div>
                      <h3>{section.name}</h3>
                      <span className="muted small">
                        {sectionDone}/{section.items.length} complete
                      </span>
                    </div>
                    <div className="title-actions" style={{ marginLeft: 8 }}>
                      {section.isFinance ? <Badge tone="gold">Finance</Badge> : null}
                    </div>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => toggleSection(section.id)} aria-label={isCollapsed ? 'Expand section' : 'Collapse section'}>
                    <ChevronDown size={17} style={{ transform: isCollapsed ? 'rotate(-90deg)' : undefined, transition: 'transform .16s ease' }} />
                  </button>
                </div>
                {!isCollapsed ? (
                  <div className="checklist-items">
                    {section.items.map((item) => {
                      const state = responses[item.id] ?? { isDone: false, isNa: false, note: '' };
                      return (
                        <div className={`checklist-item ${state.isDone ? 'done' : state.isNa ? 'na' : ''}`} key={item.id}>
                          <label className="tick">
                            <input
                              type="checkbox"
                              checked={state.isDone}
                              disabled={readOnly}
                              onChange={(event) => updateResponse(item.id, { isDone: event.target.checked, isNa: false })}
                            />
                            <span>
                              <Check size={14} strokeWidth={3} />
                            </span>
                          </label>
                          <div className="item-main">
                            <div className="row spread" style={{ gap: 12, alignItems: 'flex-start' }}>
                              <div className="item-text">{item.text}</div>
                              <button
                                type="button"
                                className={`na-toggle ${state.isNa ? 'active' : ''}`}
                                aria-pressed={state.isNa}
                                disabled={readOnly}
                                onClick={() => updateResponse(item.id, { isNa: !state.isNa, isDone: false })}
                              >
                                N/A
                              </button>
                            </div>
                            <input
                              className="input item-note"
                              placeholder={state.isNa ? 'Reason for N/A' : 'Add a note (optional)'}
                              value={state.note}
                              disabled={readOnly}
                              onChange={(event) => updateResponse(item.id, { note: event.target.value })}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </section>
            );
          })}

          <Card>
            <Field label="Additional comments / handover notes">
              <textarea
                className="textarea"
                rows={4}
                value={notes}
                disabled={readOnly}
                placeholder="Anything else the team or management should know."
                onChange={(event) => setNotes(event.target.value)}
              />
            </Field>
          </Card>
        </div>

        <aside>
          <div className="rail-card rail-sticky">
            <span className="eyebrow">Submission</span>
            <div className="row spread" style={{ marginTop: 8 }}>
              <h3>{currentStatus === 'submitted' ? 'Submitted' : 'In progress'}</h3>
              {statusBadge}
            </div>
            <div className="rail-stats">
              <div className="rail-stat">
                <small>Items</small>
                <strong>
                  {completedItems.length}/{allItems.length}
                </strong>
              </div>
              <div className="rail-stat">
                <small>Finance</small>
                <strong>{percent(financeProgress)}%</strong>
              </div>
              <div className="rail-stat">
                <small>Progress</small>
                <strong>{progress}%</strong>
              </div>
              <div className="rail-stat">
                <small>Last saved</small>
                <strong style={{ fontSize: 13 }}>
                  {submission?.updatedAt ? formatDateTime(submission.updatedAt) : 'Not yet'}
                </strong>
              </div>
            </div>

            {!readOnly ? (
              <div className="rail-actions">
                <Button variant="ghost" icon={<Save size={15} />} loading={saveMutation.isPending} onClick={() => saveMutation.mutate('draft')}>
                  Save draft
                </Button>
                <Button
                  variant="gold"
                  icon={<Send size={15} />}
                  loading={saveMutation.isPending}
                  onClick={() => saveMutation.mutate('submitted')}
                  disabled={financeDone.length !== financeItems.length}
                >
                  Submit checklist
                </Button>
                {id && isAdmin ? (
                  <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => setConfirmDelete(true)}>
                    Delete submission
                  </Button>
                ) : null}
              </div>
            ) : null}

            {financeDone.length !== financeItems.length ? (
              <p className="rail-note rail-error">
                <CircleAlert size={12} style={{ display: 'inline', verticalAlign: -2 }} /> {financeItems.length - financeDone.length} finance item(s) outstanding — complete them or mark N/A before submission.
              </p>
            ) : (
              <p className="rail-note">All finance controls are completed or marked N/A. This checklist can be submitted.</p>
            )}
            {formError ? <p className="rail-note rail-error">{formError}</p> : null}

            <div className="section-nav">
              <span className="nav-label">Sections</span>
              {service.sections.map((section) => {
                const sectionDone = section.items.filter((item) => responses[item.id]?.isDone || responses[item.id]?.isNa).length;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => document.getElementById(`section-${section.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    <span className="nav-num">{section.number}</span>
                    <span style={{ flex: 1 }}>{section.name}</span>
                    <span className="muted">
                      {sectionDone}/{section.items.length}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="rail-note">
              {lookups.company?.name ?? '630 Motions'} · {template.currency} · {reportType === 'daily' ? 'daily reporting' : 'weekly reporting'}
            </p>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete checklist"
        message="This permanently removes the submission and its responses. The audit trail keeps a record of the deletion."
        confirmLabel="Delete submission"
        busy={deleteMutation.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
      />
    </div>
  );
}
