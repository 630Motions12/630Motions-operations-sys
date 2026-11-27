import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatDateTime, formatMoney, formatWeekRange, percent } from '../lib/format';
import { DocHead, type CompanyDoc } from '../components/DocHead';
import { Button, ErrorState, Loader } from '../components/ui';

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

interface SettingsPayload {
  company: CompanyDoc;
}

interface Payload {
  company: CompanyDoc;
  template: Template;
  submission: Submission;
}

export default function ChecklistPrintPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const query = useQuery<Payload>({
    queryKey: ['print', 'checklist', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const settings = (await api.get<SettingsPayload>('/settings')).data;
      const template = (await api.get<Template>('/checklists/template')).data;
      const submission = (await api.get<Submission>(`/checklists/${id}`)).data;
      return { company: settings.company, template, submission };
    },
  });

  useEffect(() => {
    document.title = 'Checklist · 630 Motions';
  }, []);

  if (query.isLoading) {
    return (
      <div className="content" style={{ margin: '0 auto' }}>
        <Loader label="Preparing checklist…" />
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

  const { company, template, submission } = query.data;
  const service = template.services.find((entry) => entry.id === submission.serviceId);
  const responseMap = new Map(submission.responses.map((response) => [response.itemId, response]));
  const weekLabel = formatWeekRange(submission.weekStart);
  const daily = submission.reportType === 'daily';
  const periodLabel = daily ? formatDate(submission.date) : weekLabel;
  const briefingRows = template.briefing.map((prompt) => ({
    label: prompt.label,
    value: submission.briefing?.[prompt.id] ?? '',
  }));
  const metricRows = template.metrics.map((metric) => {
    const value = submission.metrics?.[metric.id];
    return {
      label: metric.label,
      value: value === undefined || value === null || value === '' ? '—' : formatMoney(value, template.currency),
    };
  });

  return (
    <div className="content" style={{ margin: '0 auto' }}>
      <div className="print-toolbar">
        <Button variant="ghost" icon={<ArrowLeft size={15} />} onClick={() => navigate(-1)}>
          Back
        </Button>
        <Button variant="gold" icon={<Printer size={15} />} onClick={() => window.print()}>
          Print / Save as PDF
        </Button>
      </div>

      <div className="doc-sheet">
        <DocHead
          company={company}
          title={daily ? 'Daily checklist' : 'Weekly checklist'}
          number={submission.serviceName}
          meta={[
            { label: daily ? 'Date' : 'Week', value: periodLabel },
            { label: 'Status', value: submission.status === 'submitted' ? 'Submitted' : 'Draft' },
            { label: 'Prepared by', value: submission.preparedName || '—' },
            { label: 'Submitted', value: submission.submittedAt ? formatDateTime(submission.submittedAt) : 'Not yet submitted' },
          ]}
        />

        <div className="doc-party">
          <div>
            <h4>Service team</h4>
            <p>
              <strong>{submission.serviceName}</strong>
              {submission.preparedRole ? (
                <>
                  <br />
                  {submission.preparedRole}
                </>
              ) : null}
            </p>
          </div>
          <div>
            <h4>{daily ? 'Checklist date' : 'Reporting week'}</h4>
            <p>
              {periodLabel}
              <br />
              Completion: <strong>{percent(submission.progress)}%</strong>
              <br />
              Finance controls: <strong>{percent(submission.financeProgress)}%</strong>
            </p>
          </div>
        </div>

        {briefingRows.length ? (
          <>
            <div className="doc-section-title">Team briefing</div>
            <table className="doc-table compact">
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Prompt</th>
                  <th>Response</th>
                </tr>
              </thead>
              <tbody>
                {briefingRows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td style={{ whiteSpace: 'pre-wrap' }}>{row.value || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        {metricRows.length ? (
          <>
            <div className="doc-section-title">{daily ? 'Daily metrics' : 'Weekly metrics'}</div>
            <table className="doc-table compact">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th style={{ textAlign: 'right' }}>Value ({template.currency})</th>
                </tr>
              </thead>
              <tbody>
                {metricRows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td style={{ textAlign: 'right' }}>{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        {service?.sections.map((section) => {
          const sectionDone = section.items.filter((item) => responseMap.get(item.id)?.isDone || responseMap.get(item.id)?.isNa).length;
          return (
            <div key={section.id}>
              <div className="doc-section-title">
                {section.number}. {section.name}
                {section.isFinance ? ' · Finance & Administration' : ''} — {sectionDone}/{section.items.length} complete
              </div>
              <table className="doc-table compact">
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>Done</th>
                    <th style={{ width: '48%' }}>Control item</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {section.items.map((item) => {
                    const response = responseMap.get(item.id);
                    return (
                      <tr key={item.id}>
                        <td style={{ textAlign: 'center' }}>{response?.isDone ? '✓' : response?.isNa ? 'N/A' : '—'}</td>
                        <td>{item.text}</td>
                        <td>{response?.note || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}

        {submission.notes ? (
          <>
            <div className="doc-section-title">Additional comments</div>
            <p className="doc-notes" style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>
              {submission.notes}
            </p>
          </>
        ) : null}

        <div className="doc-sub" style={{ marginTop: 16 }}>
          Progress {percent(submission.progress)}% · Finance {percent(submission.financeProgress)}% · Last saved{' '}
          {formatDateTime(submission.updatedAt)}
        </div>

        <div className="doc-sign">
          <div>Prepared by {submission.preparedName || 'team member'}</div>
          <div>Reviewed by management</div>
        </div>
      </div>
    </div>
  );
}
