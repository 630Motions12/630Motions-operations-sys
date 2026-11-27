import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatDateTime, formatMoney, formatMonth, formatNumber, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { DocHead, type CompanyDoc } from '../components/DocHead';
import { Button, ErrorState, Loader } from '../components/ui';

interface MonthlyPoint {
  month: string;
  income: number;
  expenses: number;
}

interface CategoryRow {
  type: string;
  category: string;
  total: number;
}

interface FinancialReport {
  from: string;
  to: string;
  totals: { income: number; expenses: number; net: number };
  monthly: MonthlyPoint[];
  categories: CategoryRow[];
}

interface ProjectReportRow extends Row {
  id: number;
  projectCode: string;
  name: string;
  clientName: string | null;
  serviceName: string | null;
  status: string;
  budget: number;
  actualIncome: number;
  actualExpenses: number;
  recordedMargin: number;
  invoicedAmount: number;
  budgetUtilization: number | null;
}

interface ProjectsReport {
  from: string;
  to: string;
  projects: ProjectReportRow[];
}

interface OutstandingInvoice extends Row {
  id: number;
  invoiceNumber: string;
  clientName: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  amountReceived: number;
  balanceDue: number;
  status: string;
  daysOverdue: number;
}

interface OutstandingReport {
  invoices: OutstandingInvoice[];
  buckets: { label: string; count: number; total: number }[];
  total: number;
}

interface PayrollReportRow extends Row {
  id: number;
  period: string;
  status: string;
  paymentDate: string | null;
  employees: number;
  gross: number;
  deductions: number;
  net: number;
  employerNssf: number;
}

interface AttendanceRow extends Row {
  employeeId: number;
  employeeNo: string | null;
  employeeName: string;
  serviceName: string | null;
  days: number;
  present: number;
  late: number;
  absent: number;
  remote: number;
}

interface AttendanceReport {
  from: string;
  to: string;
  employees: AttendanceRow[];
}

type ReportTab = 'financial' | 'projects' | 'outstanding' | 'payroll' | 'attendance';

const TITLES: Record<ReportTab, string> = {
  financial: 'Financial report',
  projects: 'Project performance',
  outstanding: 'Outstanding receivables',
  payroll: 'Payroll register',
  attendance: 'Attendance summary',
};

const isTab = (value: string | null): value is ReportTab => value !== null && value in TITLES;

interface ReportPayload {
  company: CompanyDoc;
  financial: FinancialReport | null;
  projects: ProjectsReport | null;
  outstanding: OutstandingReport | null;
  payroll: PayrollReportRow[];
  attendance: AttendanceReport | null;
}

export default function ReportPrintPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReportTab = isTab(tabParam) ? tabParam : 'financial';
  const from = params.get('from') || `${new Date().getFullYear()}-01-01`;
  const to = params.get('to') || todayISO();

  const query = useQuery<ReportPayload>({
    queryKey: ['print', 'report', tab, from, to],
    queryFn: async () => {
      const settings = (await api.get<{ company: CompanyDoc }>('/settings')).data;
      const range = { from, to };
      if (tab === 'financial') {
        const financial = (await api.get<FinancialReport>('/reports/financial', range)).data;
        return { company: settings.company, financial, projects: null, outstanding: null, payroll: [], attendance: null };
      }
      if (tab === 'projects') {
        const projects = (await api.get<ProjectsReport>('/reports/projects', range)).data;
        return { company: settings.company, financial: null, projects, outstanding: null, payroll: [], attendance: null };
      }
      if (tab === 'outstanding') {
        const outstanding = (await api.get<OutstandingReport>('/reports/outstanding')).data;
        return { company: settings.company, financial: null, projects: null, outstanding, payroll: [], attendance: null };
      }
      if (tab === 'payroll') {
        const payroll = (await api.get<PayrollReportRow[]>('/reports/payroll', range)).data ?? [];
        return { company: settings.company, financial: null, projects: null, outstanding: null, payroll, attendance: null };
      }
      const attendance = (await api.get<AttendanceReport>('/reports/attendance', range)).data;
      return { company: settings.company, financial: null, projects: null, outstanding: null, payroll: [], attendance };
    },
  });

  useEffect(() => {
    document.title = `${TITLES[tab]} · 630 Motions`;
  }, [tab]);

  if (query.isLoading) {
    return (
      <div className="content" style={{ margin: '0 auto' }}>
        <Loader label="Preparing report…" />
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

  const { company, financial, projects, outstanding, payroll, attendance } = query.data;
  const money = (value: unknown) => formatMoney(value, company.currency || 'UGX');
  const right = { textAlign: 'right' as const };
  const empty = <p className="muted small">No records for the selected period.</p>;

  const periodLabel = tab === 'outstanding' ? 'All open items' : `${formatDate(from)} – ${formatDate(to)}`;

  return (
    <div className="content" style={{ margin: '0 auto' }}>
      <div className="print-toolbar">
        <Button variant="ghost" icon={<ArrowLeft size={15} />} onClick={() => navigate('/reports')}>
          Back to reports
        </Button>
        <Button variant="gold" icon={<Printer size={15} />} onClick={() => window.print()}>
          Print / Save as PDF
        </Button>
      </div>

      <div className="doc-sheet">
        <DocHead
          company={company}
          title={TITLES[tab]}
          number={periodLabel}
          meta={[
            { label: 'Period', value: periodLabel },
            { label: 'Generated', value: formatDateTime(new Date()) },
            { label: 'Currency', value: company.currency || 'UGX' },
          ]}
        />

        {financial ? (
          <>
            <table className="doc-table">
              <thead>
                <tr>
                  <th style={{ width: '70%' }}>Summary</th>
                  <th style={right}>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Approved income</td>
                  <td style={right}>{money(financial.totals.income)}</td>
                </tr>
                <tr>
                  <td>Approved expenses</td>
                  <td style={right}>{money(financial.totals.expenses)}</td>
                </tr>
                <tr>
                  <td>
                    <strong>Net position</strong>
                  </td>
                  <td style={right}>
                    <strong>{money(financial.totals.net)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>

            <h4 className="doc-section-title">Monthly movement</h4>
            {financial.monthly.length ? (
              <table className="doc-table compact">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th style={right}>Income</th>
                    <th style={right}>Expenses</th>
                    <th style={right}>Net</th>
                  </tr>
                </thead>
                <tbody>
                  {financial.monthly.map((point) => (
                    <tr key={point.month}>
                      <td>{formatMonth(point.month)}</td>
                      <td style={right}>{money(point.income)}</td>
                      <td style={right}>{money(point.expenses)}</td>
                      <td style={right}>{money(point.income - point.expenses)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              empty
            )}

            <h4 className="doc-section-title">By category</h4>
            {financial.categories.length ? (
              <table className="doc-table compact">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Category</th>
                    <th style={right}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {financial.categories.map((category) => (
                    <tr key={`${category.type}-${category.category}`}>
                      <td>{category.type}</td>
                      <td>{category.category}</td>
                      <td style={right}>{money(category.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              empty
            )}
          </>
        ) : null}

        {projects ? (
          <>
            <h4 className="doc-section-title">Project performance</h4>
            {projects.projects.length ? (
              <table className="doc-table compact">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Client</th>
                    <th>Status</th>
                    <th style={right}>Budget</th>
                    <th style={right}>Income</th>
                    <th style={right}>Expenses</th>
                    <th style={right}>Margin</th>
                    <th style={right}>Invoiced</th>
                    <th style={right}>Used</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.projects.map((project) => (
                    <tr key={project.id}>
                      <td>
                        <strong>{project.name}</strong>
                        <div className="doc-sub">{project.projectCode}</div>
                      </td>
                      <td>{project.clientName ?? '—'}</td>
                      <td>{project.status}</td>
                      <td style={right}>{money(project.budget)}</td>
                      <td style={right}>{money(project.actualIncome)}</td>
                      <td style={right}>{money(project.actualExpenses)}</td>
                      <td style={right}>{money(project.recordedMargin)}</td>
                      <td style={right}>{money(project.invoicedAmount)}</td>
                      <td style={right}>{project.budgetUtilization === null ? '—' : `${formatNumber(project.budgetUtilization)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              empty
            )}
          </>
        ) : null}

        {outstanding ? (
          <>
            <table className="doc-table">
              <thead>
                <tr>
                  <th style={{ width: '70%' }}>Receivables</th>
                  <th style={right}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {outstanding.buckets.map((bucket) => (
                  <tr key={bucket.label}>
                    <td>
                      {bucket.label} <span className="doc-sub">{bucket.count} invoice(s)</span>
                    </td>
                    <td style={right}>{money(bucket.total)}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <strong>Total outstanding</strong>
                  </td>
                  <td style={right}>
                    <strong>{money(outstanding.total)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>

            <h4 className="doc-section-title">Open invoices</h4>
            {outstanding.invoices.length ? (
              <table className="doc-table compact">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Client</th>
                    <th>Issued</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th style={right}>Amount</th>
                    <th style={right}>Received</th>
                    <th style={right}>Balance</th>
                    <th style={right}>Overdue</th>
                  </tr>
                </thead>
                <tbody>
                  {outstanding.invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>{invoice.invoiceNumber}</td>
                      <td>{invoice.clientName}</td>
                      <td>{formatDate(invoice.issueDate)}</td>
                      <td>{formatDate(invoice.dueDate)}</td>
                      <td>{invoice.status}</td>
                      <td style={right}>{money(invoice.amount)}</td>
                      <td style={right}>{money(invoice.amountReceived)}</td>
                      <td style={right}>
                        <strong>{money(invoice.balanceDue)}</strong>
                      </td>
                      <td style={right}>{invoice.daysOverdue > 0 ? `${invoice.daysOverdue} days` : 'Current'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              empty
            )}
          </>
        ) : null}

        {payroll.length ? (
          <table className="doc-table compact">
            <thead>
              <tr>
                <th>Period</th>
                <th>Status</th>
                <th style={right}>Employees</th>
                <th style={right}>Gross</th>
                <th style={right}>Deductions</th>
                <th style={right}>Net payable</th>
                <th style={right}>Employer NSSF</th>
                <th>Paid</th>
              </tr>
            </thead>
            <tbody>
              {payroll.map((run) => (
                <tr key={run.id}>
                  <td>{formatMonth(run.period)}</td>
                  <td>{run.status}</td>
                  <td style={right}>{formatNumber(run.employees)}</td>
                  <td style={right}>{money(run.gross)}</td>
                  <td style={right}>{money(run.deductions)}</td>
                  <td style={right}>
                    <strong>{money(run.net)}</strong>
                  </td>
                  <td style={right}>{money(run.employerNssf)}</td>
                  <td>{run.paymentDate ? formatDate(run.paymentDate) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>
                  <strong>Period total</strong>
                </td>
                <td style={right}>{formatNumber(payroll.reduce((sum, run) => sum + run.employees, 0))}</td>
                <td style={right}>{money(payroll.reduce((sum, run) => sum + run.gross, 0))}</td>
                <td style={right}>{money(payroll.reduce((sum, run) => sum + run.deductions, 0))}</td>
                <td style={right}>
                  <strong>{money(payroll.reduce((sum, run) => sum + run.net, 0))}</strong>
                </td>
                <td style={right}>{money(payroll.reduce((sum, run) => sum + run.employerNssf, 0))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        ) : null}

        {attendance ? (
          attendance.employees.length ? (
            <table className="doc-table compact">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Employee no.</th>
                  <th>Service line</th>
                  <th style={right}>Days</th>
                  <th style={right}>Present</th>
                  <th style={right}>Late</th>
                  <th style={right}>Absent</th>
                  <th style={right}>Remote</th>
                </tr>
              </thead>
              <tbody>
                {attendance.employees.map((row) => (
                  <tr key={row.employeeId}>
                    <td>{row.employeeName}</td>
                    <td>{row.employeeNo ?? '—'}</td>
                    <td>{row.serviceName ?? '—'}</td>
                    <td style={right}>{formatNumber(row.days)}</td>
                    <td style={right}>{formatNumber(row.present)}</td>
                    <td style={right}>{formatNumber(row.late)}</td>
                    <td style={right}>{formatNumber(row.absent)}</td>
                    <td style={right}>{formatNumber(row.remote)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            empty
          )
        ) : null}

        {tab === 'payroll' && !payroll.length ? empty : null}

        <div className="doc-notes">
          <p>
            Generated from 630 Motions Operations. Financial figures include approved transactions only; voided records are excluded. Page 1 of the
            printed report may span multiple pages.
          </p>
        </div>

        <div className="doc-sign">
          <div>Prepared by management</div>
          <div>Date</div>
        </div>
      </div>
    </div>
  );
}
