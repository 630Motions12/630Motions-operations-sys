import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Download, FileSpreadsheet, Printer, TrendingUp } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney, formatMonth, formatNumber, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { DataTable } from '../components/DataTable';
import { Badge, Button, Card, CardHeader, ErrorState, Field, Loader, Meter, PageHeader, StatusBadge } from '../components/ui';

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
  budgetVariance: number;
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

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'financial', label: 'Financial' },
  { key: 'projects', label: 'Projects' },
  { key: 'outstanding', label: 'Outstanding' },
  { key: 'payroll', label: 'Payroll' },
  { key: 'attendance', label: 'Attendance' },
];

const EXPORTS: { type: string; label: string }[] = [
  { type: 'finance', label: 'Finance CSV' },
  { type: 'invoices', label: 'Invoices CSV' },
  { type: 'payroll', label: 'Payroll CSV' },
  { type: 'attendance', label: 'Attendance CSV' },
  { type: 'checklist', label: 'Daily checklists CSV' },
  { type: 'weekly-checklists', label: 'Weekly staff CSV' },
];

export default function ReportsPage() {
  const toast = useToast();
  const lookups = useLookups();
  const [tab, setTab] = useState<ReportTab>('financial');
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(todayISO());

  const query = useQuery({
    queryKey: ['reports', from, to],
    queryFn: async () => {
      const params = { from, to };
      const [financial, projects, outstanding, payroll, attendance] = await Promise.all([
        api.get<FinancialReport>('/reports/financial', params),
        api.get<ProjectsReport>('/reports/projects', params),
        api.get<OutstandingReport>('/reports/outstanding'),
        api.get<PayrollReportRow[]>('/reports/payroll', params),
        api.get<AttendanceReport>('/reports/attendance', params),
      ]);
      return {
        financial: financial.data,
        projects: projects.data,
        outstanding: outstanding.data,
        payroll: payroll.data ?? [],
        attendance: attendance.data,
      };
    },
  });

  const exportCsv = async (type: string) => {
    try {
      await api.download('/reports/export', { type, from, to }, `630motions-${type}-${to}.csv`);
      toast.success(`${type} export downloaded.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  if (query.isLoading) return <Loader label="Compiling reports…" />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const { financial, projects, outstanding, payroll, attendance } = query.data;
  const maxCategory = Math.max(1, ...financial.categories.map((category) => category.total));

  return (
    <div>
      <PageHeader
        eyebrow="Management reporting"
        title="Reports"
        subtitle={`Consolidated operational, financial and payroll reporting in ${lookups.currency}. Approved transactions only.`}
        actions={
          <div className="row" style={{ gap: 8 }}>
            <Button
              variant="gold"
              size="sm"
              icon={<Printer size={14} />}
              onClick={() => window.open(`/print/report?tab=${tab}&from=${from}&to=${to}`, '_blank', 'noopener')}
            >
              Print / PDF
            </Button>
            {EXPORTS.map((entry) => (
              <Button key={entry.type} variant="ghost" size="sm" icon={<Download size={14} />} onClick={() => void exportCsv(entry.type)}>
                {entry.label}
              </Button>
            ))}
          </div>
        }
      />

      <div className="filter-bar">
        <Field label="From">
          <input className="input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="To">
          <input className="input" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <div className="row" style={{ gap: 8, marginLeft: 'auto' }}>
          {TABS.map((entry) => (
            <Button key={entry.key} variant={tab === entry.key ? 'gold' : 'ghost'} size="sm" onClick={() => setTab(entry.key)}>
              {entry.label}
            </Button>
          ))}
        </div>
      </div>

      {tab === 'financial' ? (
        <>
          <div className="stat-grid" style={{ marginBottom: 18 }}>
            <div className="stat-card">
              <span className="stat-label">
                <TrendingUp size={14} /> Income
              </span>
              <strong>{formatMoney(financial.totals.income)}</strong>
              <small>Approved income {formatDate(financial.from)} – {formatDate(financial.to)}</small>
            </div>
            <div className="stat-card">
              <span className="stat-label">
                <BarChart3 size={14} /> Expenses
              </span>
              <strong>{formatMoney(financial.totals.expenses)}</strong>
              <small>Approved expenditure in the period</small>
            </div>
            <div className="stat-card stat-dark">
              <span className="stat-label">
                <FileSpreadsheet size={14} /> Net position
              </span>
              <strong>{formatMoney(financial.totals.net)}</strong>
              <small>Income less expenses</small>
            </div>
            <div className="stat-card">
              <span className="stat-label">
                <BarChart3 size={14} /> Entries
              </span>
              <strong>{formatNumber(financial.categories.length)}</strong>
              <small>Distinct approved categories</small>
            </div>
          </div>

          <div className="report-grid">
            <Card>
              <CardHeader title="Monthly movement" subtitle="Approved income and expenses by month." />
              {financial.monthly.length ? (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer>
                    <AreaChart data={financial.monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="report-income" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#C9A227" stopOpacity={0.45} />
                          <stop offset="100%" stopColor="#C9A227" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="report-expense" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#1B1B1F" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#1B1B1F" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8e3d8" vertical={false} />
                      <XAxis dataKey="month" tickFormatter={(value) => String(value).slice(5)} tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(value) => formatMoney(value, lookups.currency, true)} tick={{ fontSize: 10 }} width={70} />
                      <Tooltip
                        formatter={(value, name) => [formatMoney(value), name === 'income' ? 'Income' : 'Expenses']}
                        labelFormatter={(value) => formatMonth(value)}
                      />
                      <Area type="monotone" dataKey="income" stroke="#C9A227" fill="url(#report-income)" strokeWidth={2} />
                      <Area type="monotone" dataKey="expenses" stroke="#1B1B1F" fill="url(#report-expense)" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="muted small">No approved transactions in this period.</p>
              )}
            </Card>

            <Card>
              <CardHeader title="By category" subtitle="Largest approved categories in the period." />
              {financial.categories.length ? (
                <div className="stack" style={{ gap: 14 }}>
                  {financial.categories.slice(0, 10).map((category) => (
                    <div key={`${category.type}-${category.category}`}>
                      <div className="spread" style={{ marginBottom: 6 }}>
                        <span>
                          <strong>{category.category}</strong>{' '}
                          <Badge tone={category.type === 'Income' ? 'gold' : 'slate'}>{category.type}</Badge>
                        </span>
                        <strong>{formatMoney(category.total)}</strong>
                      </div>
                      <Meter value={(category.total / maxCategory) * 100} tone={category.type === 'Income' ? 'gold' : 'slate'} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted small">No categorised transactions yet.</p>
              )}
            </Card>
          </div>
        </>
      ) : null}

      {tab === 'projects' ? (
        <Card>
          <CardHeader title="Project performance" subtitle="Budget, approved income, expenses and recorded margin per project." />
          <DataTable<ProjectReportRow>
            columns={[
              {
                key: 'name',
                header: 'Project',
                render: (row) => (
                  <div>
                    <strong>{row.name}</strong>
                    <div className="sub-cell">{[row.projectCode, row.clientName, row.serviceName].filter(Boolean).join(' · ')}</div>
                  </div>
                ),
              },
              { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
              { key: 'budget', header: 'Budget', align: 'right', render: (row) => formatMoney(row.budget) },
              { key: 'actualIncome', header: 'Income', align: 'right', render: (row) => <span style={{ color: 'var(--green)' }}>{formatMoney(row.actualIncome)}</span> },
              { key: 'actualExpenses', header: 'Expenses', align: 'right', render: (row) => formatMoney(row.actualExpenses) },
              {
                key: 'recordedMargin',
                header: 'Margin',
                align: 'right',
                render: (row) => (
                  <strong style={{ color: row.recordedMargin >= 0 ? 'var(--green)' : 'var(--red)' }}>{formatMoney(row.recordedMargin)}</strong>
                ),
              },
              { key: 'invoicedAmount', header: 'Invoiced', align: 'right', render: (row) => formatMoney(row.invoicedAmount) },
              {
                key: 'budgetUtilization',
                header: 'Budget used',
                render: (row) => (
                  <div style={{ minWidth: 130 }}>
                    <Meter
                      value={row.budgetUtilization ?? 0}
                      tone={row.budgetUtilization === null ? 'slate' : row.budgetUtilization > 100 ? 'red' : 'gold'}
                    />
                    <span className="muted small">{row.budgetUtilization === null ? 'No budget' : `${formatNumber(row.budgetUtilization)}%`}</span>
                  </div>
                ),
              },
            ]}
            rows={projects.projects}
            emptyTitle="No projects"
            emptyDescription="Create projects to see budget and margin reporting."
          />
        </Card>
      ) : null}

      {tab === 'outstanding' ? (
        <>
          <div className="stat-grid" style={{ marginBottom: 18 }}>
            {outstanding.buckets.map((bucket) => (
              <div key={bucket.label} className="stat-card">
                <span className="stat-label">{bucket.label}</span>
                <strong>{formatMoney(bucket.total)}</strong>
                <small>{bucket.count} invoice(s) outstanding</small>
              </div>
            ))}
          </div>
          <div className="run-banner">
            <div>
              <span className="eyebrow">Receivables</span>
              <h2>{formatMoney(outstanding.total)}</h2>
              <p>{outstanding.invoices.length} open invoice(s) across all ageing buckets.</p>
            </div>
            <Badge tone={outstanding.total > 0 ? 'amber' : 'green'}>{outstanding.total > 0 ? 'Collectable' : 'Settled'}</Badge>
          </div>
          <Card>
            <CardHeader title="Outstanding invoices" subtitle="Receivables ordered by due date." />
            <DataTable<OutstandingInvoice>
              columns={[
                { key: 'invoiceNumber', header: 'Invoice', render: (row) => <strong>{row.invoiceNumber}</strong> },
                { key: 'clientName', header: 'Client' },
                { key: 'issueDate', header: 'Issued', render: (row) => formatDate(row.issueDate) },
                { key: 'dueDate', header: 'Due', render: (row) => formatDate(row.dueDate) },
                { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
                { key: 'amount', header: 'Amount', align: 'right', render: (row) => formatMoney(row.amount) },
                { key: 'amountReceived', header: 'Received', align: 'right', render: (row) => formatMoney(row.amountReceived) },
                {
                  key: 'balanceDue',
                  header: 'Balance',
                  align: 'right',
                  render: (row) => <strong>{formatMoney(row.balanceDue)}</strong>,
                },
                {
                  key: 'daysOverdue',
                  header: 'Overdue',
                  align: 'right',
                  render: (row) => (row.daysOverdue > 0 ? <Badge tone="red">{row.daysOverdue} days</Badge> : <Badge tone="green">Current</Badge>),
                },
              ]}
              rows={outstanding.invoices}
              emptyTitle="Nothing outstanding"
              emptyDescription="All invoices are settled or still in draft."
            />
          </Card>
        </>
      ) : null}

      {tab === 'payroll' ? (
        <Card>
          <CardHeader title="Payroll register" subtitle={`Runs with periods inside ${formatDate(from)} – ${formatDate(to)}.`} />
          <DataTable<PayrollReportRow>
            columns={[
              { key: 'period', header: 'Period', render: (row) => <strong>{formatMonth(row.period)}</strong> },
              { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
              { key: 'employees', header: 'Employees', align: 'right', render: (row) => formatNumber(row.employees) },
              { key: 'gross', header: 'Gross', align: 'right', render: (row) => formatMoney(row.gross) },
              { key: 'deductions', header: 'Deductions', align: 'right', render: (row) => formatMoney(row.deductions) },
              { key: 'net', header: 'Net payable', align: 'right', render: (row) => <strong>{formatMoney(row.net)}</strong> },
              { key: 'employerNssf', header: 'Employer NSSF', align: 'right', render: (row) => formatMoney(row.employerNssf) },
              { key: 'paymentDate', header: 'Paid', render: (row) => (row.paymentDate ? formatDate(row.paymentDate) : <span className="muted">—</span>) },
            ]}
            rows={payroll}
            footer={
              payroll.length ? (
                <tr>
                  <td colSpan={2}>
                    <strong>Period total</strong>
                  </td>
                  <td className="align-right">{formatNumber(payroll.reduce((sum, row) => sum + row.employees, 0))}</td>
                  <td className="align-right">{formatMoney(payroll.reduce((sum, row) => sum + row.gross, 0))}</td>
                  <td className="align-right">{formatMoney(payroll.reduce((sum, row) => sum + row.deductions, 0))}</td>
                  <td className="align-right">
                    <strong>{formatMoney(payroll.reduce((sum, row) => sum + row.net, 0))}</strong>
                  </td>
                  <td className="align-right">{formatMoney(payroll.reduce((sum, row) => sum + row.employerNssf, 0))}</td>
                  <td />
                </tr>
              ) : undefined
            }
            emptyTitle="No payroll runs"
            emptyDescription="Create a payroll run to populate this register."
          />
        </Card>
      ) : null}

      {tab === 'attendance' ? (
        <Card>
          <CardHeader title="Attendance summary" subtitle={`Recorded attendance between ${formatDate(from)} and ${formatDate(to)}.`} />
          <DataTable<AttendanceRow>
            columns={[
              {
                key: 'employeeName',
                header: 'Employee',
                render: (row) => (
                  <div>
                    <strong>{row.employeeName}</strong>
                    <div className="sub-cell">{[row.employeeNo, row.serviceName].filter(Boolean).join(' · ') || '—'}</div>
                  </div>
                ),
              },
              { key: 'days', header: 'Days logged', align: 'right' },
              { key: 'present', header: 'Present', align: 'right', render: (row) => <Badge tone="green">{row.present}</Badge> },
              { key: 'late', header: 'Late', align: 'right', render: (row) => <Badge tone="amber">{row.late}</Badge> },
              { key: 'absent', header: 'Absent', align: 'right', render: (row) => <Badge tone="red">{row.absent}</Badge> },
              { key: 'remote', header: 'Remote', align: 'right', render: (row) => <Badge tone="blue">{row.remote}</Badge> },
            ]}
            rows={attendance.employees}
            emptyTitle="No attendance records"
            emptyDescription="Attendance entries appear here once logged for the period."
          />
        </Card>
      ) : null}

      <Card tone="gold" className="mt-24">
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <FileSpreadsheet size={18} />
          <div>
            <strong>Export notes</strong>
            <p className="muted small">
              CSV exports are generated by the server for the selected period where applicable. Financial reports include approved transactions only;
              voided records are excluded.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
