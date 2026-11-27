import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { currentMonth, formatDate, formatMonth, formatMoney } from '../lib/format';
import { useLookups } from '../components/LookupContext';
import { Button, Card, CardHeader, ErrorState, Field, Loader, Meter, PageHeader } from '../components/ui';

interface OverheadData {
  month: string;
  from: string;
  to: string;
  income: number;
  expenses: number;
  net: number;
  overheadTotal: number;
  otherExpenses: number;
  categories: { category: string; total: number }[];
  daily: { date: string; total: number }[];
}

export default function OverheadsPage() {
  const lookups = useLookups();
  const navigate = useNavigate();
  const [month, setMonth] = useState(currentMonth);

  const query = useQuery({
    queryKey: ['finance-overheads', month],
    queryFn: async () => (await api.get<OverheadData>('/finance/overheads', { month })).data,
  });

  if (query.isLoading) return <Loader label="Compiling overheads…" />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const data = query.data;
  const maxCategory = Math.max(1, ...data.categories.map((category) => category.total));
  const maxDay = Math.max(1, ...data.daily.map((day) => day.total));

  return (
    <div>
      <PageHeader
        eyebrow="Commercial"
        title="Overheads"
        subtitle="Approved monthly income and overhead spending, grouped from your daily finance entries."
        actions={
          <Button variant="gold" icon={<Wallet size={15} />} onClick={() => navigate('/finance')}>
            Record an expense
          </Button>
        }
      />

      <div className="filter-bar">
        <Field label="Month">
          <input className="input" type="month" value={month} onChange={(event) => setMonth(event.target.value || currentMonth())} />
        </Field>
        <div className="row" style={{ marginLeft: 'auto', alignItems: 'center', gap: 8 }}>
          <CalendarDays size={15} className="muted" />
          <span className="muted small">
            {formatMonth(data.month)} · {formatDate(data.from)} – {formatDate(data.to)}
          </span>
        </div>
      </div>

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <div className="stat-card">
          <span className="stat-label">
            <TrendingUp size={14} /> Income
          </span>
          <strong>{formatMoney(data.income)}</strong>
          <small>Approved income this month</small>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            <Wallet size={14} /> Overheads
          </span>
          <strong style={{ color: 'var(--red)' }}>{formatMoney(data.overheadTotal)}</strong>
          <small>Rent, utilities, transport, staff costs</small>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            <TrendingDown size={14} /> Other expenses
          </span>
          <strong>{formatMoney(data.otherExpenses)}</strong>
          <small>Approved expenses outside the overhead list</small>
        </div>
        <div className="stat-card stat-dark">
          <span className="stat-label">Net this month</span>
          <strong>{formatMoney(data.net)}</strong>
          <small>Income less all approved expenses</small>
        </div>
      </div>

      <div className="report-grid">
        <Card>
          <CardHeader title="Overhead breakdown" subtitle={`${formatMonth(data.month)} · approved expenses by category.`} />
          <div className="stack" style={{ gap: 14 }}>
            {data.categories.map((category) => (
              <div key={category.category}>
                <div className="spread" style={{ marginBottom: 6 }}>
                  <span>
                    <strong>{category.category}</strong>
                    <span className="muted small">
                      {' '}
                      · {data.overheadTotal > 0 ? `${Math.round((category.total / data.overheadTotal) * 100)}%` : '0%'}
                    </span>
                  </span>
                  <strong>{formatMoney(category.total)}</strong>
                </div>
                <Meter value={(category.total / maxCategory) * 100} tone="gold" />
              </div>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 16 }}>
            Tag daily expenses in the Finance register as Rent, Water, Electricity, Transport, Staff food, Allowance, Salary or Internet
            to have them counted here.
          </p>
        </Card>

        <Card>
          <CardHeader title="Daily spend" subtitle="Approved expenses recorded each day this month." />
          {data.daily.length ? (
            <div className="stack" style={{ gap: 12 }}>
              {data.daily.map((day) => (
                <div key={day.date}>
                  <div className="spread" style={{ marginBottom: 5 }}>
                    <span className="small">
                      {new Date(`${day.date}T12:00:00`).toLocaleDateString('en-GB', {
                        weekday: 'short',
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                    <strong className="small">{formatMoney(day.total)}</strong>
                  </div>
                  <Meter value={(day.total / maxDay) * 100} tone="slate" />
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small">No approved expenses recorded for this month yet.</p>
          )}
        </Card>
      </div>

      <Card tone="gold" className="mt-24">
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <Wallet size={18} />
          <div>
            <strong>{lookups.currency} figure from approved records only</strong>
            <p className="muted small">
              Entries recorded in the Finance register stay pending until a second administrator approves them; only approved expenses feed
              this overhead view.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
