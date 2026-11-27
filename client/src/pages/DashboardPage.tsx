import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FolderKanban,
  ListTodo,
  LogIn,
  Plus,
  ReceiptText,
  TrendingUp,
  Users2,
  Wallet,
} from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatDateTime, formatMoney, formatMonth, formatWeekRange, percent, statusTone, titleCase } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { Badge, Button, Card, CardHeader, Loader, ErrorState, PageHeader, StatusBadge } from '../components/ui';

interface DashboardData {
  generatedAt: string;
  currency: string;
  companyName: string;
  scope: { manager: boolean; role: string; services: string[] };
  stats: {
    activeClients: number;
    activeProjects: number;
    employees: number;
    openTasks: number;
    overdueTasks: number;
    monthIncome: number | null;
    monthExpenses: number | null;
    monthNet: number | null;
    outstanding: { total: number; count: number; overdueCount: number } | null;
  };
  taskBreakdown: { status: string; count: number }[];
  financeTrend: { month: string; label: string; income: number; expenses: number }[];
  myTasks: { id: number; title: string; status: string; priority: string; dueDate: string | null; serviceId: string | null }[];
  checklist: {
    date: string;
    weekStart: string;
    weekEnd: string;
    services: { id: string; name: string; accent: string; status: string; progress: number; financeProgress: number; submittedAt: string | null }[];
    staff: { id: number; fullName: string; staffCategory: string | null; serviceIds: string[]; submitted: number; total: number; status: string }[];
    submitted: number;
    total: number;
  };
  payroll: { id: number; period: string; status: string; approvedAt: string | null; paymentDate: string | null } | null;
  upcomingHires: { id: number; hireNumber: string; clientName: string; assetName: string; startDate: string; endDate: string; status: string }[];
  recentActivity: { id: number; action: string; actor: string; occurredAt: string; entityType: string; entityId: string }[];
  attendanceToday: { status: string; checkIn: string | null; checkOut: string | null } | null;
}

const CHART_GOLD = '#c9a227';
const CHART_INK = '#24242a';

function StatCard({
  icon,
  label,
  value,
  note,
  dark,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  note?: string;
  dark?: boolean;
}) {
  return (
    <div className={`stat-card ${dark ? 'stat-dark' : ''}`}>
      <span className="stat-label">
        {icon}
        {label}
      </span>
      <strong>{value}</strong>
      {note ? <small>{note}</small> : null}
    </div>
  );
}

function Ring({ value }: { value: number }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent(value) / 100) * circumference;
  return (
    <div className="ring" title={`${percent(value)}% submitted`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="track" cx="50" cy="50" r={radius} />
        <circle className="value" cx="50" cy="50" r={radius} strokeDasharray={circumference} strokeDashoffset={offset} />
      </svg>
      <strong>{percent(value)}%</strong>
    </div>
  );
}

export default function DashboardPage() {
  const { user, isManager } = useAuth();
  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await api.get<DashboardData>('/dashboard')).data,
  });

  if (query.isLoading) return <Loader label="Assembling today's operations picture…" />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const data = query.data;
  const checklistPercent = data.checklist.total ? (data.checklist.submitted / data.checklist.total) * 100 : 0;
  const totalTasks = data.taskBreakdown.reduce((sum, row) => sum + row.count, 0);

  return (
    <div>
      <PageHeader
        eyebrow={formatWeekRange(data.checklist.weekStart)}
        title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user?.fullName?.split(' ')[0] ?? 'team'}`}
        subtitle={`${data.companyName} · daily staff checklists, weekly summaries and commercial health at a glance.`}
        actions={
          <>
            <Button variant="ghost" icon={<Plus size={15} />} onClick={() => (window.location.href = '/tasks')}>
              New task
            </Button>
            <Button variant="gold" icon={<ClipboardCheck size={16} />} onClick={() => (window.location.href = '/checklists')}>
              Daily checklists
            </Button>
          </>
        }
      />

      <div className="stat-grid">
        <StatCard icon={<FolderKanban size={15} />} label="Active projects" value={data.stats.activeProjects} note={`${data.stats.activeClients} active clients`} />
        <StatCard icon={<ListTodo size={15} />} label="Open tasks" value={data.stats.openTasks} note={`${data.stats.overdueTasks} overdue`} />
        <StatCard icon={<Users2 size={15} />} label="Employees" value={data.stats.employees} note="Active, contract or on leave" />
        <StatCard
          icon={<ClipboardCheck size={15} />}
          label="Daily checklists"
          value={`${data.checklist.submitted}/${data.checklist.total}`}
          note={isManager ? 'Staff service reports submitted today' : 'Your service reports submitted today'}
          dark
        />
        {isManager && data.stats.monthIncome !== null ? (
          <>
            <StatCard icon={<TrendingUp size={15} />} label="Income this month" value={formatMoney(data.stats.monthIncome)} note={`Expenses ${formatMoney(data.stats.monthExpenses ?? 0)}`} />
            <StatCard icon={<Wallet size={15} />} label="Net this month" value={formatMoney(data.stats.monthNet ?? 0)} note="Approved transactions only" />
            <StatCard
              icon={<ReceiptText size={15} />}
              label="Outstanding invoices"
              value={formatMoney(data.stats.outstanding?.total ?? 0)}
              note={`${data.stats.outstanding?.count ?? 0} invoices · ${data.stats.outstanding?.overdueCount ?? 0} overdue`}
            />
          </>
        ) : null}
      </div>

      <div className="dashboard-grid" style={{ marginTop: 18 }}>
        <Card>
          <div className="day-hero">
            <div className="hero-card">
              <span className="eyebrow">Daily checklist coverage</span>
              <h2>{isManager ? 'Staff reporting' : 'Your service reporting'} for {formatDate(data.checklist.date)}</h2>
              <p>{isManager
                ? 'Every active staff member submits their assigned service checklists each working day.'
                : 'Complete your service checklists today. Finance controls must be completed or marked N/A before submission.'}</p>
              <div className="hero-progress">
                <Ring value={checklistPercent} />
                <div className="hero-stats">
                  <div className="hero-stat">
                    <span>Submitted</span>
                    <strong>{data.checklist.submitted}</strong>
                  </div>
                  <div className="hero-stat">
                    <span>Outstanding</span>
                    <strong>{Math.max(0, data.checklist.total - data.checklist.submitted)}</strong>
                  </div>
                  <div className="hero-stat">
                    <span>Your attendance</span>
                    <strong>{data.attendanceToday?.status ?? 'Not recorded'}</strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="checklist-status-list">
              {isManager ? (
                data.checklist.staff.length === 0 ? (
                  <p className="muted small">No active staff accounts are assigned to daily checklists.</p>
                ) : data.checklist.staff.map((member) => (
                  <Link key={member.id} to={`/checklists?view=daily&date=${data.checklist.date}`} className="checklist-status">
                    <span className={`dot ${member.status === 'submitted' ? 'ok' : member.status === 'draft' ? 'warn' : ''}`} />
                    <span className="copy">
                      <strong>{member.fullName}</strong>
                      <small>
                        {member.status === 'unassigned'
                          ? 'No service team assigned'
                          : `${member.submitted}/${member.total} service checklists · ${member.status === 'submitted' ? 'Submitted' : member.status === 'draft' ? 'Draft saved' : 'Not started'}`}
                      </small>
                    </span>
                    <Badge tone={member.status === 'submitted' ? 'green' : member.status === 'draft' ? 'amber' : 'slate'}>
                      {member.total ? `${Math.round((member.submitted / member.total) * 100)}%` : 'Unassigned'}
                    </Badge>
                  </Link>
                ))
              ) : data.checklist.services.length === 0 ? (
                <p className="muted small">No service teams are assigned to you.</p>
              ) : data.checklist.services.map((service) => (
                <Link key={service.id} to={`/checklists?date=${data.checklist.date}`} className="checklist-status">
                  <span className={`dot ${service.status === 'submitted' ? 'ok' : service.status === 'draft' ? 'warn' : ''}`} />
                  <span className="copy">
                    <strong>{service.name}</strong>
                    <small>
                      {service.status === 'missing'
                        ? 'Not started'
                        : `${service.status === 'submitted' ? 'Submitted' : 'Draft'} · ${service.progress}% complete`}
                    </small>
                  </span>
                  <Badge tone={service.status === 'submitted' ? 'green' : service.status === 'draft' ? 'amber' : 'slate'}>
                    {service.financeProgress}% finance
                  </Badge>
                </Link>
              ))}
            </div>
          </div>
        </Card>

        <div className="stack">
          <Card>
            <CardHeader
              title="My task queue"
              subtitle={`${data.myTasks.length} open assignments`}
              action={
                <Link to="/tasks" className="link-btn">
                  View all <ArrowUpRight size={13} />
                </Link>
              }
            />
            {data.myTasks.length === 0 ? (
              <p className="muted small">Nothing open in your queue. New assignments will appear here.</p>
            ) : (
              <div className="task-list">
                {data.myTasks.map((task) => (
                  <div className="task-row" key={task.id}>
                    <div className="task-main">
                      <strong>{task.title}</strong>
                      <small>
                        {task.dueDate ? `Due ${formatDate(task.dueDate)}` : 'No due date'} · {task.serviceId ?? 'General'}
                      </small>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <Badge tone={statusTone(task.priority)}>{task.priority}</Badge>
                      <StatusBadge status={task.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {isManager && data.recentActivity.length > 0 ? (
            <Card>
              <CardHeader title="Recent activity" subtitle="Latest audited actions" />
              <div className="activity">
                {data.recentActivity.map((event) => (
                  <div className="activity-row" key={event.id}>
                    <span className="activity-dot" />
                    <div>
                      <strong>{titleCase(event.action)}</strong>
                      <time>
                        {event.actor ?? 'system'} · {formatDateTime(event.occurredAt)}
                      </time>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <div className="dashboard-grid" style={{ marginTop: 18 }}>
        {isManager ? (
          <Card>
            <CardHeader title="Income and expenses" subtitle="Approved transactions, last six months" />
            {data.financeTrend.every((row) => row.income === 0 && row.expenses === 0) ? (
              <p className="muted small">No approved finance transactions yet.</p>
            ) : (
              <div className="chart-box">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.financeTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={CHART_GOLD} stopOpacity={0.32} />
                        <stop offset="100%" stopColor={CHART_GOLD} stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={CHART_INK} stopOpacity={0.1} />
                        <stop offset="100%" stopColor={CHART_INK} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e0d5" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#7c766a' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#7c766a' }} axisLine={false} tickLine={false} tickFormatter={(value) => formatMoney(value, 'UGX', true)} width={72} />
                    <Tooltip formatter={(value) => formatMoney(value)} contentStyle={{ borderRadius: 12, border: '1px solid #e5e0d5', fontSize: 12 }} />
                    <Area type="monotone" dataKey="income" name="Income" stroke={CHART_GOLD} strokeWidth={2} fill="url(#incomeFill)" />
                    <Area type="monotone" dataKey="expenses" name="Expenses" stroke={CHART_INK} strokeWidth={1.6} fill="url(#expenseFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="legend">
              <span>
                <i style={{ background: CHART_GOLD }} /> Income
              </span>
              <span>
                <i style={{ background: CHART_INK }} /> Expenses
              </span>
            </div>
          </Card>
        ) : null}

        <Card>
          <CardHeader
            title="Task pipeline"
            subtitle={`${totalTasks} tasks across all statuses`}
            action={
              <Link to="/tasks" className="link-btn">
                Open tasks <ArrowUpRight size={13} />
              </Link>
            }
          />
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.taskBreakdown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e0d5" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#7c766a' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7c766a' }} axisLine={false} tickLine={false} width={32} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e5e0d5', fontSize: 12 }} />
                <Bar dataKey="count" name="Tasks" radius={[7, 7, 0, 0]}>
                  {data.taskBreakdown.map((entry) => (
                    <Cell key={entry.status} fill={entry.status === 'Completed' ? CHART_GOLD : entry.status === 'Blocked' ? '#b3382c' : CHART_INK} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="dashboard-grid" style={{ marginTop: 18 }}>
        <Card>
          <CardHeader
            title="Upcoming equipment hires"
            subtitle="Reserved or issued equipment returning soon"
            action={
              <Link to="/hires" className="link-btn">
                All hires <ArrowUpRight size={13} />
              </Link>
            }
          />
          {data.upcomingHires.length === 0 ? (
            <p className="muted small">No equipment is currently reserved or issued.</p>
          ) : (
            <div className="task-list">
              {data.upcomingHires.map((hire) => (
                <div className="task-row" key={hire.id}>
                  <div className="task-main">
                    <strong>
                      {hire.assetName ?? hire.hireNumber} · {hire.clientName}
                    </strong>
                    <small>
                      {formatDate(hire.startDate)} → {formatDate(hire.endDate)}
                    </small>
                  </div>
                  <StatusBadge status={hire.status} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="stack">
          {isManager && data.payroll ? (
            <Card>
              <CardHeader
                title="Payroll"
                subtitle={formatMonth(data.payroll.period)}
                action={
                  <Link to={`/payroll/${data.payroll?.id}`} className="link-btn">
                    Open run <ArrowUpRight size={13} />
                  </Link>
                }
              />
              <div className="row spread">
                <div>
                  <strong>{formatMonth(data.payroll.period)}</strong>
                  <p className="muted small">{data.payroll.paymentDate ? `Paid ${formatDate(data.payroll.paymentDate)}` : 'Awaiting payment'}</p>
                </div>
                <StatusBadge status={data.payroll.status} />
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Quick links" subtitle="Jump straight to daily work" />
            <div className="grid-2">
              {[
                { to: '/checklists', label: 'Daily checklists', icon: ClipboardCheck },
                { to: '/tasks', label: 'My tasks', icon: ListTodo },
                { to: '/attendance', label: 'Attendance', icon: CalendarClock },
                { to: '/leave', label: 'Leave', icon: Clock3 },
                ...(isManager
                  ? [
                      { to: '/finance', label: 'Finance register', icon: Wallet },
                      { to: '/reports', label: 'Reports', icon: Activity },
                    ]
                  : []),
              ].map((link) => (
                <Link key={link.to} to={link.to} className="nav-link" style={{ color: 'var(--text)' }}>
                  <link.icon size={16} />
                  <span>{link.label}</span>
                </Link>
              ))}
            </div>
          </Card>

          {data.attendanceToday ? (
            <Card>
              <CardHeader title="Your attendance today" subtitle={data.attendanceToday.status} />
              <div className="row spread">
                <span className="muted small">
                  <LogIn size={13} style={{ display: 'inline', verticalAlign: -2 }} /> Check-in {data.attendanceToday.checkIn ?? '—'}
                </span>
                <span className="muted small">
                  <Briefcase size={13} style={{ display: 'inline', verticalAlign: -2 }} /> Check-out {data.attendanceToday.checkOut ?? '—'}
                </span>
              </div>
            </Card>
          ) : null}

          {data.stats.overdueTasks > 0 ? (
            <Card tone="gold">
              <div className="row" style={{ gap: 10 }}>
                <AlertTriangle size={18} />
                <div>
                  <strong>{data.stats.overdueTasks} overdue task{data.stats.overdueTasks === 1 ? '' : 's'}</strong>
                  <p className="muted small">Review ownership and due dates with the team.</p>
                </div>
              </div>
            </Card>
          ) : (
            <Card>
              <div className="row" style={{ gap: 10 }}>
                <CheckCircle2 size={18} />
                <div>
                  <strong>No overdue tasks</strong>
                  <p className="muted small">The team is on top of its commitments.</p>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
