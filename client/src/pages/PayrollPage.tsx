import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Banknote, Plus } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { currentMonth, formatDateTime, formatMoney, formatMonth } from '../lib/format';
import type { Row } from '../lib/types';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { DataTable } from '../components/DataTable';
import { Badge, Button, Card, CardHeader, ErrorState, Field, Loader, Modal, PageHeader, StatusBadge } from '../components/ui';

export interface PayrollTotals {
  employees: number;
  gross: number;
  deductions: number;
  net: number;
  employerNssf: number;
}

export interface PayrollRun extends Row {
  id: number;
  period: string;
  status: string;
  notes: string | null;
  totals: PayrollTotals;
  createdByName?: string | null;
  submittedByName?: string | null;
  approvedByName?: string | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
  paymentDate?: string | null;
  paymentReference?: string | null;
  approvalNote?: string | null;
}

export default function PayrollPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const lookups = useLookups();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ period: currentMonth(), notes: '' });
  const [formError, setFormError] = useState('');

  const query = useQuery({
    queryKey: ['payroll-summary'],
    queryFn: async () => (await api.get<{ current: PayrollRun | null; recent: PayrollRun[] }>('/payroll/summary')).data,
  });

  const createRun = useMutation({
    mutationFn: async () => {
      const response = await api.post<PayrollRun>('/payroll/runs', { period: form.period, notes: form.notes || undefined });
      return response.data;
    },
    onSuccess: async (run) => {
      toast.success('Payroll run created as a draft.');
      setOpen(false);
      setForm({ period: currentMonth(), notes: '' });
      await queryClient.invalidateQueries({ queryKey: ['payroll-summary'] });
      navigate(`/payroll/${run.id}`);
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  if (query.isLoading) return <Loader label="Loading payroll…" />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const current = query.data.current;
  const recent = query.data.recent ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="People & payroll"
        title="Payroll"
        subtitle={`Uganda PAYE and NSSF statutory processing in ${lookups.payroll?.currency ?? lookups.currency}. Maker-checker approval is required before payment.`}
        actions={
          <Button variant="gold" icon={<Plus size={16} />} onClick={() => setOpen(true)}>
            New payroll run
          </Button>
        }
      />

      {current ? (
        <>
          <div className="run-banner">
            <div>
              <span className="eyebrow">Current run</span>
              <h2>{formatMonth(current.period)}</h2>
              <p>
                {current.totals.employees} employee line(s) · gross {formatMoney(current.totals.gross)} · net {formatMoney(current.totals.net)}
              </p>
            </div>
            <div className="row" style={{ gap: 10 }}>
              <StatusBadge status={current.status} />
              <Link to={`/payroll/${current.id}`}>
                <Button variant="gold" icon={<ArrowUpRight size={15} />}>
                  Open run
                </Button>
              </Link>
            </div>
          </div>

          <div className="payroll-summary">
            <div className="payroll-total">
              <small>Employees</small>
              <strong>{current.totals.employees}</strong>
            </div>
            <div className="payroll-total">
              <small>Gross pay</small>
              <strong>{formatMoney(current.totals.gross)}</strong>
            </div>
            <div className="payroll-total">
              <small>Total deductions</small>
              <strong>{formatMoney(current.totals.deductions)}</strong>
            </div>
            <div className="payroll-total">
              <small>Net payable</small>
              <strong>{formatMoney(current.totals.net)}</strong>
            </div>
            <div className="payroll-total">
              <small>Employer NSSF</small>
              <strong>{formatMoney(current.totals.employerNssf)}</strong>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 18 }}>
            <Card>
              <CardHeader title="Approval trail" subtitle="Who prepared, submitted, approved and paid." />
              <dl className="kv">
                <dt>Prepared by</dt>
                <dd>{current.createdByName ?? '—'}</dd>
                <dt>Submitted by</dt>
                <dd>
                  {current.submittedByName ?? '—'}
                  {current.submittedAt ? <span className="muted small"> · {formatDateTime(current.submittedAt)}</span> : null}
                </dd>
                <dt>Approved by</dt>
                <dd>
                  {current.approvedByName ?? '—'}
                  {current.approvedAt ? <span className="muted small"> · {formatDateTime(current.approvedAt)}</span> : null}
                </dd>
                <dt>Paid</dt>
                <dd>{current.paymentDate ? `${current.paymentDate}${current.paymentReference ? ` · ${current.paymentReference}` : ''}` : 'Not yet paid'}</dd>
                <dt>Notes</dt>
                <dd>{current.notes ?? current.approvalNote ?? '—'}</dd>
              </dl>
            </Card>
            <Card tone="gold">
              <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                <Banknote size={20} />
                <div>
                  <strong>Statutory references</strong>
                  <p className="muted small" style={{ marginTop: 5 }}>
                    PAYE follows the Uganda Revenue Authority monthly bands. NSSF is applied at {lookups.payroll?.nssfEmployeeRate ?? 5}% employee and{' '}
                    {lookups.payroll?.nssfEmployerRate ?? 10}% employer. Confirm current guidance with your accountant before processing.
                  </p>
                  <Badge tone="gold">{lookups.payroll?.currency ?? 'UGX'}</Badge>
                </div>
              </div>
            </Card>
          </div>
        </>
      ) : (
        <Card tone="gold" className="mb-0">
          <p className="muted small">No payroll runs yet. Create a run for the current month to begin.</p>
        </Card>
      )}

      <div className="section-title" style={{ marginTop: 24 }}>
        <h2>Recent payroll runs</h2>
        <p>Twelve most recent runs, newest period first.</p>
      </div>

      <Card>
        <DataTable
          columns={[
            {
              key: 'period',
              header: 'Period',
              render: (row) => (
                <div>
                  <strong>{formatMonth(row.period)}</strong>
                  <div className="sub-cell">{row.notes ?? 'Payroll period'}</div>
                </div>
              ),
            },
            { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
            { key: 'employees', header: 'Employees', align: 'right', render: (row) => row.totals.employees },
            { key: 'gross', header: 'Gross', align: 'right', render: (row) => formatMoney(row.totals.gross) },
            { key: 'deductions', header: 'Deductions', align: 'right', render: (row) => formatMoney(row.totals.deductions) },
            { key: 'net', header: 'Net payable', align: 'right', render: (row) => <strong>{formatMoney(row.totals.net)}</strong> },
            {
              key: 'paymentDate',
              header: 'Paid',
              render: (row) => (row.paymentDate ? row.paymentDate : <span className="muted">—</span>),
            },
          ]}
          rows={recent}
          emptyTitle="No payroll runs"
          emptyDescription="Create a run to generate employee lines and statutory calculations."
          actions={(row) => (
            <Link to={`/payroll/${row.id}`} className="link-btn">
              Open <ArrowUpRight size={13} />
            </Link>
          )}
        />
      </Card>

      <Modal
        open={open}
        title="New payroll run"
        subtitle="One run per calendar month. Employee lines are generated from active employees."
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="gold"
              loading={createRun.isPending}
              onClick={() => {
                setFormError('');
                createRun.mutate();
              }}
            >
              Create draft
            </Button>
          </>
        }
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            createRun.mutate();
          }}
        >
          <Field label="Payroll period" required hint="Format: month and year.">
            <input className="input" type="month" value={form.period} onChange={(event) => setForm({ ...form, period: event.target.value })} />
          </Field>
          <Field label="Notes">
            <input className="input" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="e.g. October salaries" />
          </Field>
          {formError ? <p className="form-error span-2">{formError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}
