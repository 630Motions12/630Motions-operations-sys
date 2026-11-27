import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatDateTime, formatWeekRange, startOfWeekISO, titleCase, todayISO } from '../lib/format';
import { DocHead, type CompanyDoc } from '../components/DocHead';
import { Button, ErrorState, Loader } from '../components/ui';

interface BriefingPrompt {
  id: string;
  label: string;
}

interface SummaryItem {
  id: number | null;
  serviceId: string;
  serviceName: string;
  status: 'draft' | 'submitted' | 'missing';
  progress: number;
  financeProgress: number;
  briefing: Record<string, string>;
  notes: string;
  submittedAt: string | null;
}

interface SummaryDay {
  date: string;
  status: 'submitted' | 'draft' | 'missing' | 'upcoming' | 'unassigned';
  submitted: number;
  total: number;
  items: SummaryItem[];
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
    days: SummaryDay[];
  }>;
}

interface Payload {
  company: CompanyDoc;
  briefing: BriefingPrompt[];
  summary: WeeklySummary;
}

const statusLabel = (status: string): string => status === 'in-progress' ? 'In progress' : titleCase(status);

export default function ChecklistSummaryPrintPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const view = params.get('view') === 'weekly' ? 'weekly' : 'daily';
  const daily = view === 'daily';
  const date = params.get('date') ?? todayISO();
  const week = startOfWeekISO(params.get('week') ?? date);
  const staffId = params.get('staff') ?? '';
  const period = daily ? formatDate(date) : formatWeekRange(week);

  const query = useQuery<Payload>({
    queryKey: ['print', 'checklist-summary', view, date, week, staffId],
    queryFn: async () => {
      const [settings, template, summary] = await Promise.all([
        api.get<{ company: CompanyDoc }>('/settings'),
        api.get<{ briefing: BriefingPrompt[] }>('/checklists/template'),
        api.get<WeeklySummary>('/checklists/weekly-summary', { week }),
      ]);
      return { company: settings.data.company, briefing: template.data.briefing ?? [], summary: summary.data };
    },
  });

  useEffect(() => {
    document.title = `${daily ? 'Daily' : 'Weekly'} checklists · 630 Motions`;
  }, [daily]);

  if (query.isLoading) {
    return (
      <div className="content" style={{ margin: '0 auto' }}>
        <Loader label="Preparing checklists…" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <div className="content" style={{ margin: '0 auto' }}>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  const { company, briefing, summary } = query.data;
  const staff = summary.staff.filter((member) => !staffId || String(member.id) === staffId);
  const daysFor = (member: WeeklySummary['staff'][number]): SummaryDay[] => daily
    ? member.days.filter((day) => day.date === date)
    : member.days;
  const reportsFor = (member: WeeklySummary['staff'][number]) => daysFor(member).flatMap((day) => day.items);
  const submittedReports = staff.reduce((total, member) => total + reportsFor(member).filter((item) => item.status === 'submitted').length, 0);
  const expectedReports = staff.reduce((total, member) => daily
    ? total + (daysFor(member)[0]?.total ?? 0)
    : total + member.expectedItems, 0);
  const backUrl = daily ? `/checklists?view=daily&date=${encodeURIComponent(date)}` : `/checklists?view=weekly&week=${encodeURIComponent(week)}`;

  return (
    <div className="content" style={{ margin: '0 auto' }}>
      <div className="print-toolbar">
        <Button variant="ghost" icon={<ArrowLeft size={15} />} onClick={() => navigate(backUrl)}>
          Back to checklists
        </Button>
        <Button variant="gold" icon={<Printer size={15} />} onClick={() => window.print()}>
          Print / Save as PDF
        </Button>
      </div>

      <div className="doc-sheet">
        <DocHead
          company={company}
          title={daily ? 'Daily staff checklists' : 'General weekly checklists'}
          number={period}
          meta={[
            { label: 'Period', value: period },
            { label: 'Staff included', value: String(staff.length) },
            { label: 'Generated', value: formatDateTime(new Date()) },
          ]}
        />

        <div className="doc-section-title">Coverage summary</div>
        <table className="doc-table compact">
          <thead>
            <tr>
              <th>Staff member</th>
              <th>Category</th>
              <th>Service team(s)</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Reports</th>
              {!daily ? <th style={{ textAlign: 'right' }}>Completion</th> : null}
            </tr>
          </thead>
          <tbody>
            {staff.map((member) => {
              const day = daysFor(member)[0];
              const submitted = reportsFor(member).filter((item) => item.status === 'submitted').length;
              const expected = daily ? day?.total ?? 0 : member.expectedItems;
              return (
                <tr key={member.id}>
                  <td><strong>{member.fullName}</strong></td>
                  <td>{member.staffCategory ? titleCase(member.staffCategory) : '—'}</td>
                  <td>{member.services.map((service) => service.name).join(', ') || 'Unassigned'}</td>
                  <td>{statusLabel(daily ? day?.status ?? 'missing' : member.status)}</td>
                  <td style={{ textAlign: 'right' }}>{submitted}/{expected}</td>
                  {!daily ? <td style={{ textAlign: 'right' }}>{member.completion}%</td> : null}
                </tr>
              );
            })}
            {!staff.length ? (
              <tr><td colSpan={daily ? 5 : 6}>No staff checklists found for this selection.</td></tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>Total submitted service checklists</td>
              <td style={{ textAlign: 'right' }}>{submittedReports}/{expectedReports}</td>
              {!daily ? <td /> : null}
            </tr>
          </tfoot>
        </table>

        {staff.map((member) => {
          const days = daysFor(member);
          return (
            <section className="checklist-print-staff" key={member.id}>
              <div className="checklist-print-staff-head">
                <div>
                  <div className="doc-section-title">Staff checklist</div>
                  <h2>{member.fullName}</h2>
                  <p>{member.staffCategory ? titleCase(member.staffCategory) : member.username} · {member.services.map((service) => service.name).join(', ') || 'No service assigned'}</p>
                </div>
                <div>
                  <strong>{statusLabel(daily ? days[0]?.status ?? 'missing' : member.status)}</strong>
                  <p>{daily ? `${days[0]?.submitted ?? 0}/${days[0]?.total ?? 0} service reports` : `${member.submittedDays}/${member.expectedDays} days · ${member.completion}% complete`}</p>
                </div>
              </div>

              {days.map((day) => (
                <div className="checklist-print-day" key={day.date}>
                  <h3>{formatDate(day.date)} <span>· {statusLabel(day.status)}</span></h3>
                  <table className="doc-table compact">
                    <thead>
                      <tr>
                        <th>Service team</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Progress</th>
                        <th style={{ textAlign: 'right' }}>Finance</th>
                        <th>Submitted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {day.items.map((item) => (
                        <tr key={item.serviceId}>
                          <td><strong>{item.serviceName}</strong></td>
                          <td>{statusLabel(item.status)}</td>
                          <td style={{ textAlign: 'right' }}>{item.progress}%</td>
                          <td style={{ textAlign: 'right' }}>{item.financeProgress}%</td>
                          <td>{item.submittedAt ? formatDateTime(item.submittedAt) : '—'}</td>
                        </tr>
                      ))}
                      {!day.items.length ? <tr><td colSpan={5}>No service checklist is assigned for this day.</td></tr> : null}
                    </tbody>
                  </table>

                  {day.items.filter((item) => item.status !== 'missing').map((item) => (
                    <div className="checklist-print-report" key={item.serviceId}>
                      <div className="doc-section-title">{item.serviceName} briefing</div>
                      {briefing.map((prompt) => item.briefing[prompt.id] ? (
                        <div key={prompt.id}>
                          <strong>{prompt.label}</strong>
                          <p>{item.briefing[prompt.id]}</p>
                        </div>
                      ) : null)}
                      {item.notes ? (
                        <div>
                          <strong>Additional comments / handover notes</strong>
                          <p>{item.notes}</p>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ))}

              <div className="doc-section-title">Blockers</div>
              {member.blockers.length ? (
                <ul className="checklist-print-list">
                  {member.blockers.map((blocker, index) => (
                    <li key={`${blocker.date}:${blocker.serviceName}:${index}`}><strong>{formatDate(blocker.date)} · {blocker.serviceName}:</strong> {blocker.text}</li>
                  ))}
                </ul>
              ) : <p>None recorded.</p>}

              <div className="doc-section-title">Client follow-ups</div>
              {member.clientsWaiting.length ? (
                <ul className="checklist-print-list">
                  {member.clientsWaiting.map((followUp, index) => (
                    <li key={`${followUp.date}:${followUp.serviceName}:${index}`}><strong>{formatDate(followUp.date)} · {followUp.serviceName}:</strong> {followUp.text}</li>
                  ))}
                </ul>
              ) : <p>None recorded.</p>}

              <div className="doc-sign">
                <div>Staff signature / date</div>
                <div>Reviewed by management / date</div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
