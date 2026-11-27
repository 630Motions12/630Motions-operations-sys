import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Plus, Printer, Users2 } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { PageMeta, Row } from '../lib/types';
import { addDaysISO, addWeeksISO, formatDate, formatWeekRange, startOfWeekISO, titleCase, todayISO } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { useLookups } from '../components/LookupContext';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, Button, Card, ErrorState, Field, Loader, Meter, PageHeader, Pagination, StatusBadge } from '../components/ui';

interface TemplateService {
  id: string;
  name: string;
  description: string | null;
  accent: string;
  sections: { id: number; number: string; name: string; isFinance: boolean; items: { id: string; text: string }[] }[];
}

interface SubmissionRow {
  id: number;
  serviceId: string;
  serviceName: string;
  reportType: 'daily' | 'weekly';
  date: string | null;
  weekStart: string;
  status: 'draft' | 'submitted';
  preparedBy: number;
  preparedName: string;
  progress: number;
  financeProgress: number;
  submittedAt: string | null;
}

interface WeeklySummary {
  weekStart: string;
  weekEnd: string;
  totals: { staff: number; complete: number; partial: number; missing: number; unassigned: number; submittedDays: number; expectedDays: number };
  staff: Array<{
    id: number;
    fullName: string;
    username: string;
    staffCategory: 'partnership' | 'business_development' | null;
    services: Array<{ id: string; name: string }>;
    status: 'complete' | 'in-progress' | 'partial' | 'missing' | 'unassigned';
    submittedDays: number;
    expectedDays: number;
    submittedItems: number;
    expectedItems: number;
    completion: number;
    blockers: Array<{ date: string; serviceName: string; text: string }>;
    clientsWaiting: Array<{ date: string; serviceName: string; text: string }>;
    days: Array<{
      date: string;
      expected: boolean;
      status: 'submitted' | 'draft' | 'missing' | 'upcoming' | 'unassigned';
      submitted: number;
      total: number;
      items: Array<{
        id: number | null;
        serviceId: string;
        serviceName: string;
        status: 'draft' | 'submitted' | 'missing';
        progress: number;
        financeProgress: number;
        briefing: Record<string, string>;
        notes: string;
        submittedAt: string | null;
      }>;
    }>;
  }>;
}

const columns: Column<Row>[] = [
  { key: 'date', header: 'Date', render: (row) => formatDate(row.date ?? row.weekStart) },
  {
    key: 'serviceName',
    header: 'Service',
    render: (row) => <strong>{row.serviceName}</strong>,
  },
  { key: 'preparedName', header: 'Staff', render: (row) => row.preparedName || '—' },
  {
    key: 'progress',
    header: 'Completion',
    width: '180px',
    render: (row) => (
      <div>
        <Meter value={Number(row.progress)} />
        <div className="sub-cell">{row.progress}% complete · {row.financeProgress}% finance</div>
      </div>
    ),
  },
  { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
];

export default function ChecklistsPage() {
  const { isManager, user } = useAuth();
  const { currency } = useLookups();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [view, setView] = useState<'daily' | 'weekly'>(isManager && searchParams.get('view') === 'weekly' ? 'weekly' : 'daily');
  const [date, setDate] = useState(searchParams.get('date') ?? todayISO());
  const [week, setWeek] = useState(startOfWeekISO(searchParams.get('week') ?? searchParams.get('date') ?? todayISO()));
  const [selectedStaff, setSelectedStaff] = useState(searchParams.get('staff') ?? '');
  const [serviceId, setServiceId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const requestedView = searchParams.get('view');
    if (requestedView === 'weekly' && isManager) setView('weekly');
    else if (requestedView === 'daily') setView('daily');
    const requestedDate = searchParams.get('date');
    if (requestedDate) {
      setDate(requestedDate);
      if (isManager) setWeek(startOfWeekISO(requestedDate));
    }
    const requestedWeek = searchParams.get('week');
    if (requestedWeek) setWeek(startOfWeekISO(requestedWeek));
    setSelectedStaff(searchParams.get('staff') ?? '');
    setPage(1);
  }, [searchParams, isManager]);

  const templateQuery = useQuery({
    queryKey: ['checklist-template'],
    queryFn: async () => (await api.get<{ services: TemplateService[]; briefing: { id: string; label: string }[] }>('/checklists/template')).data,
  });

  const listQuery = useQuery({
    queryKey: ['checklists', { date, week, serviceId, status, page, manager: isManager }],
    queryFn: async () => {
      const response = await api.get<SubmissionRow[]>('/checklists', {
        reportType: 'daily',
        date: isManager ? undefined : date,
        weekStart: isManager ? week : undefined,
        serviceId: serviceId || undefined,
        status: status || undefined,
        page,
        pageSize: 20,
      });
      return { rows: response.data ?? [], meta: response.meta as PageMeta | undefined };
    },
  });

  const summaryQuery = useQuery({
    queryKey: ['weekly-checklists', week],
    enabled: isManager,
    queryFn: async () => (await api.get<WeeklySummary>('/checklists/weekly-summary', { week })).data,
  });

  const accessibleServices = useMemo(() => {
    const services = templateQuery.data?.services ?? [];
    if (isManager) return services;
    return services.filter((service) => user?.serviceIds.includes(service.id));
  }, [templateQuery.data, isManager, user?.serviceIds]);

  if (templateQuery.isLoading || (isManager && summaryQuery.isLoading)) return <Loader label="Loading checklists…" />;
  if (templateQuery.isError) return <ErrorState message={errorMessage(templateQuery.error)} onRetry={() => void templateQuery.refetch()} />;
  if (isManager && summaryQuery.isError) return <ErrorState message={errorMessage(summaryQuery.error)} onRetry={() => void summaryQuery.refetch()} />;

  const submissions = listQuery.data?.rows ?? [];
  const summary = summaryQuery.data;
  const submissionFor = (id: string) => submissions.find((row) => row.serviceId === id && row.date === date);
  const changeDate = (next: string) => {
    setDate(next);
    if (isManager) setWeek(startOfWeekISO(next));
    setPage(1);
  };
  const movePeriod = (offset: number) => {
    if (view === 'weekly') {
      setWeek((current) => addWeeksISO(current, offset));
    } else {
      changeDate(addDaysISO(date, offset));
    }
    setPage(1);
  };
  const resetPeriod = () => {
    if (view === 'weekly') setWeek(startOfWeekISO());
    else changeDate(todayISO());
    setPage(1);
  };
  const startHref = () => {
    const targetService = accessibleServices.find((service) => !submissionFor(service.id)) ?? accessibleServices[0];
    return `/checklists/new?service=${targetService?.id ?? ''}&date=${date}`;
  };

  return (
    <div>
      <PageHeader
        eyebrow="Daily and weekly reporting"
        title={view === 'weekly' ? 'Weekly staff summaries' : 'Daily checklists'}
        subtitle={view === 'weekly'
          ? 'Each staff member’s daily reports are consolidated into one general weekly checklist for management.'
          : `Every staff member completes their assigned service checklist each working day. Amounts in ${currency}.`}
        actions={!isManager ? (
          <Button variant="gold" icon={<Plus size={16} />} onClick={() => navigate(startHref())} disabled={!accessibleServices.length}>
            {submissions.some((row) => row.date === date && row.status === 'submitted') ? 'Open today’s checklists' : 'Start today’s checklist'}
          </Button>
        ) : (
          <Link
            to={view === 'weekly'
              ? `/print/checklists?view=weekly&week=${encodeURIComponent(week)}`
              : `/print/checklists?view=daily&date=${encodeURIComponent(date)}`}
            target="_blank"
            rel="noreferrer"
          >
            <Button variant="gold" icon={<Printer size={16} />}>
              {view === 'weekly' ? 'Print weekly checklists' : 'Print daily checklists'}
            </Button>
          </Link>
        )}
      />

      <div className="filter-bar">
        {isManager ? (
          <div className="row" style={{ gap: 6 }}>
            <Button variant={view === 'daily' ? 'gold' : 'ghost'} size="sm" icon={<CalendarDays size={14} />} onClick={() => setView('daily')}>
              Daily coverage
            </Button>
            <Button variant={view === 'weekly' ? 'gold' : 'ghost'} size="sm" icon={<Users2 size={14} />} onClick={() => setView('weekly')}>
              Weekly summaries
            </Button>
          </div>
        ) : null}
        <Field label={view === 'weekly' ? 'Reporting week' : 'Checklist date'}>
          <input
            className="input"
            type="date"
            value={view === 'weekly' ? week : date}
            max={todayISO()}
            onChange={(event) => {
              const value = event.target.value;
              if (!value) return;
              if (view === 'weekly') setWeek(startOfWeekISO(value));
              else changeDate(value);
              setPage(1);
            }}
          />
        </Field>
        <Button variant="ghost" icon={<ChevronLeft size={15} />} onClick={() => movePeriod(-1)}>Previous</Button>
        <Button variant="ghost" icon={<ChevronRight size={15} />} onClick={() => movePeriod(1)}>Next</Button>
        <Button variant="ghost" icon={<ClipboardCheck size={15} />} onClick={resetPeriod}>{view === 'weekly' ? 'This week' : 'Today'}</Button>
        {view === 'daily' ? (
          <Field label="Service team">
            <select className="select" value={serviceId} onChange={(event) => { setServiceId(event.target.value); setPage(1); }}>
              <option value="">All service teams</option>
              {accessibleServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select>
          </Field>
        ) : null}
        <Field label="Status">
          <select className="select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
          </select>
        </Field>
      </div>

      {view === 'daily' && !isManager ? (
        <>
          <div className="section-title">
            <h2>Your service checklists · {formatDate(date)}</h2>
            <p>Complete the briefing, mark each control done or N/A, close finance checks and submit at the end of the day.</p>
          </div>
          <div className="grid-3" style={{ marginBottom: 22 }}>
            {accessibleServices.map((service) => {
              const submission = submissionFor(service.id);
              const href = submission ? `/checklists/${submission.id}` : `/checklists/new?service=${service.id}&date=${date}`;
              return (
                <Card key={service.id}>
                  <div className="row spread" style={{ alignItems: 'flex-start' }}>
                    <div>
                      <span className="eyebrow">{service.sections.reduce((sum, section) => sum + section.items.length, 0)} control items</span>
                      <h3 style={{ marginTop: 4 }}>{service.name}</h3>
                    </div>
                    {submission ? <StatusBadge status={submission.status} /> : <span className="badge badge-slate">Not started</span>}
                  </div>
                  <p className="muted small" style={{ marginTop: 8, minHeight: 38 }}>{service.description ?? 'Daily service controls and reporting.'}</p>
                  <div style={{ marginTop: 12 }}>
                    <Meter value={Number(submission?.progress ?? 0)} tone={submission?.status === 'submitted' ? 'green' : 'gold'} />
                    <div className="sub-cell" style={{ marginTop: 6 }}>
                      {submission ? `${submission.progress}% complete · ${submission.financeProgress}% finance` : 'No submission yet'}
                    </div>
                  </div>
                  <div className="row spread" style={{ marginTop: 14 }}>
                    <span className="muted small">{submission?.submittedAt ? `Submitted ${formatDate(submission.submittedAt)}` : 'Due today'}</span>
                    <Link to={href}>
                      <Button variant={submission?.status === 'submitted' ? 'ghost' : 'gold'} size="sm" icon={<ArrowRight size={14} />}>
                        {submission ? (submission.status === 'submitted' ? 'Review' : 'Continue') : 'Start'}
                      </Button>
                    </Link>
                  </div>
                </Card>
              );
            })}
            {!accessibleServices.length ? (
              <Card><p className="muted small">No service team is assigned to your account. Ask an administrator to assign one.</p></Card>
            ) : null}
          </div>
        </>
      ) : null}

      {view === 'daily' && isManager && summary ? (
        <>
          <div className="section-title">
            <h2>Staff coverage · {formatDate(date)}</h2>
            <p>Submitted service checklists across every active staff member. Open a report to review the daily briefing and controls.</p>
          </div>
          <div className="grid-3" style={{ marginBottom: 22 }}>
            {summary.staff.map((member) => {
              const day = member.days.find((entry) => entry.date === date);
              return (
                <Card key={member.id}>
                  <div className="row spread" style={{ alignItems: 'flex-start' }}>
                    <div>
                      <span className="eyebrow">{member.staffCategory ? titleCase(member.staffCategory) : member.username}</span>
                      <h3 style={{ marginTop: 4 }}>{member.fullName}</h3>
                    </div>
                    {day ? <StatusBadge status={day.status} /> : <span className="badge badge-slate">No reports</span>}
                  </div>
                  <p className="muted small" style={{ marginTop: 8 }}>{member.services.map((service) => service.name).join(' · ') || 'No service assigned'}</p>
                  <div className="stack" style={{ marginTop: 12, gap: 8 }}>
                    {(day?.items ?? []).map((item) => (
                      <div className="row spread" key={item.serviceId}>
                        <span className="small">{item.serviceName}</span>
                        {item.id ? (
                          <Link to={`/checklists/${item.id}`} className="link-btn">
                            {item.status === 'submitted' ? 'Review' : item.status === 'draft' ? 'Draft' : 'Missing'} <ArrowRight size={12} />
                          </Link>
                        ) : <Badge tone="slate">Missing</Badge>}
                      </div>
                    ))}
                    {!day?.items.length ? <p className="muted small">No daily checklist is expected until a service team is assigned.</p> : null}
                  </div>
                  <div className="row spread" style={{ marginTop: 14 }}>
                    <span className="muted small">{day ? `${day.submitted}/${day.total} submitted` : 'No reports expected'}</span>
                    <Link
                      to={`/print/checklists?view=daily&date=${encodeURIComponent(date)}&staff=${member.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="link-btn"
                    >
                      <Printer size={13} /> Print staff day
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      ) : null}

      {view === 'weekly' && isManager && summary ? (
        <>
          <div className="stat-grid" style={{ marginBottom: 18 }}>
            <div className="stat-card"><span className="stat-label"><Users2 size={15} />Active staff</span><strong>{summary.totals.staff}</strong><small>Included in this weekly summary</small></div>
            <div className="stat-card"><span className="stat-label"><CheckCircle2 size={15} />Complete</span><strong>{summary.totals.complete}</strong><small>All five working days submitted</small></div>
            <div className="stat-card"><span className="stat-label"><ClipboardCheck size={15} />Partial</span><strong>{summary.totals.partial}</strong><small>Week in progress or reports missing</small></div>
            <div className="stat-card"><span className="stat-label"><CalendarDays size={15} />Unassigned</span><strong>{summary.totals.unassigned}</strong><small>Staff without a service team</small></div>
          </div>
          <div className="section-title">
            <h2>General weekly checklists · {formatWeekRange(week)}</h2>
            <p>Daily answers, blockers, client follow-ups and completion are grouped by staff member.</p>
          </div>
          <div className="stack" style={{ marginBottom: 22 }}>
            {summary.staff.map((member) => (
              <Card key={member.id}>
                <div className="row spread" style={{ alignItems: 'flex-start', gap: 16 }}>
                  <div>
                    <span className="eyebrow">{member.staffCategory ? titleCase(member.staffCategory) : member.username}</span>
                    <h3 style={{ marginTop: 4 }}>{member.fullName}</h3>
                    <p className="muted small" style={{ marginTop: 4 }}>{member.services.map((service) => service.name).join(' · ') || 'No service assigned'}</p>
                  </div>
                  <div style={{ minWidth: 190 }}>
                    <div className="row spread"><StatusBadge status={member.status} /><span className="small">{member.completion}%</span></div>
                    <Meter value={member.completion} tone={member.status === 'complete' ? 'green' : 'gold'} />
                    <div className="sub-cell" style={{ marginTop: 6 }}>{member.submittedDays}/{member.expectedDays} days · {member.submittedItems}/{member.expectedItems} service reports</div>
                  </div>
                </div>
                <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <Badge tone={member.blockers.length ? 'red' : 'slate'}>{member.blockers.length} blocker(s)</Badge>
                  <Badge tone={member.clientsWaiting.length ? 'amber' : 'slate'}>{member.clientsWaiting.length} client follow-up(s)</Badge>
                  <Link
                    to={`/print/checklists?view=weekly&week=${encodeURIComponent(week)}&staff=${member.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="link-btn"
                    style={{ marginLeft: 'auto' }}
                  >
                    <Printer size={13} /> Print staff week
                  </Link>
                </div>
                <details key={`${member.id}:${selectedStaff === String(member.id)}`} open={selectedStaff === String(member.id)} style={{ marginTop: 14 }}>
                  <summary className="link-btn" style={{ cursor: 'pointer' }}>Daily reports and briefing</summary>
                  <div className="stack" style={{ marginTop: 12 }}>
                    {member.days.map((day) => (
                      <div key={day.date} className="report-day">
                        <div className="row spread">
                          <strong>{formatDate(day.date)}</strong>
                          <StatusBadge status={day.status} />
                        </div>
                        {day.items.map((item) => (
                          <div key={item.serviceId} style={{ marginTop: 10 }}>
                            <div className="row spread">
                              <span className="small"><strong>{item.serviceName}</strong> · {item.progress}% complete · {item.financeProgress}% finance</span>
                              {item.id ? <Link to={`/checklists/${item.id}`} className="link-btn">Open <ArrowRight size={12} /></Link> : <Badge tone="slate">Missing</Badge>}
                            </div>
                            {item.status !== 'missing' ? (
                              <div className="brief-grid" style={{ marginTop: 8 }}>
                                {(templateQuery.data?.briefing ?? []).map((prompt) => item.briefing[prompt.id] ? (
                                  <div key={prompt.id}>
                                    <span className="eyebrow">{prompt.label}</span>
                                    <p className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 3 }}>{item.briefing[prompt.id]}</p>
                                  </div>
                                ) : null)}
                                {item.notes ? <div><span className="eyebrow">Handover notes</span><p className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 3 }}>{item.notes}</p></div> : null}
                              </div>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </details>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <div className="section-title">
        <h2>Submission history</h2>
        <p>Daily staff reports for the selected period. Submitted staff checklists are locked unless an administrator reopens them.</p>
      </div>
      <Card>
        {listQuery.isError ? (
          <ErrorState message={errorMessage(listQuery.error)} onRetry={() => void listQuery.refetch()} />
        ) : (
          <DataTable
            columns={columns}
            rows={submissions}
            loading={listQuery.isFetching}
            emptyTitle="No daily checklists found"
            emptyDescription="Choose another date or week, or start a staff checklist."
            onRowClick={(row) => navigate(`/checklists/${row.id}`)}
            actions={(row) => (
              <>
                <Link to={`/checklists/${row.id}`} className="link-btn">{row.status === 'submitted' ? 'Review' : 'Open'} <ArrowRight size={13} /></Link>
                <Link to={`/print/checklist/${row.id}`} target="_blank" rel="noreferrer" className="link-btn" style={{ marginLeft: 12 }}>
                  <Printer size={13} /> Print
                </Link>
              </>
            )}
          />
        )}
        <Pagination meta={listQuery.data?.meta} onPage={setPage} />
      </Card>

      <div className="mt-24 muted small row" style={{ gap: 6 }}>
        <CheckCircle2 size={14} /> Finance &amp; Administration controls must be completed or marked N/A before submission.
        <ClipboardCheck size={14} style={{ marginLeft: 10 }} /> Admins are notified when all five daily reports for a staff member are submitted.
      </div>
    </div>
  );
}
