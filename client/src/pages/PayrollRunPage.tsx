import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Ban,
  Banknote,
  Calculator,
  Check,
  ChevronLeft,
  Pencil,
  Plus,
  Printer,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDateTime, formatMoney, formatMonth, todayISO } from '../lib/format';
import type { Row } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { DataTable } from '../components/DataTable';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  ErrorState,
  Field,
  Loader,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import type { PayrollRun } from './PayrollPage';

interface PayrollRecord extends Row {
  id: number;
  runId: number;
  employeeId: number;
  employeeName: string;
  employeeNo: string | null;
  position: string | null;
  serviceName: string | null;
  basicSalary: number;
  allowances: number;
  paye: number;
  employeeNssf: number;
  otherDeductions: number;
  employerNssf: number;
  grossPay: number;
  totalDeductions: number;
  netPay: number;
  notes: string | null;
}

type PayrollRunDetail = PayrollRun & {
  createdBy?: number | null;
  submittedBy?: number | null;
  records: PayrollRecord[];
};

type ModalKind = 'line' | 'decision' | 'pay' | 'cancel' | null;

const emptyLine = { employeeId: '', basicSalary: '', allowances: '0', otherDeductions: '0', notes: '' };

export default function PayrollRunPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const lookups = useLookups();
  const { user, isAdmin } = useAuth();

  const query = useQuery({
    queryKey: ['payroll-run', id],
    enabled: Boolean(id),
    queryFn: async () => (await api.get<PayrollRunDetail>(`/payroll/runs/${id}`)).data,
  });

  const [modal, setModal] = useState<ModalKind>(null);
  const [editing, setEditing] = useState<PayrollRecord | null>(null);
  const [form, setForm] = useState(emptyLine);
  const [decision, setDecision] = useState<'Approved' | 'Rejected'>('Approved');
  const [decisionNote, setDecisionNote] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [paymentReference, setPaymentReference] = useState('');
  const [cancelNote, setCancelNote] = useState('');
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deletingLine, setDeletingLine] = useState<PayrollRecord | null>(null);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['payroll-run', id] });
    await queryClient.invalidateQueries({ queryKey: ['payroll-summary'] });
    await queryClient.invalidateQueries({ queryKey: ['/payroll/runs'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const runAction = useMutation({
    mutationFn: async ({ path, body, method = 'post' }: { path: string; body?: unknown; method?: 'post' | 'delete'; success: string }) => {
      if (method === 'delete') await api.delete(path);
      else await api.post(path, body);
    },
    onSuccess: async (_result, variables) => {
      toast.success(variables.success);
      await refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const saveLine = useMutation({
    mutationFn: async () => {
      const payload = {
        basicSalary: Number(form.basicSalary),
        allowances: Number(form.allowances || 0),
        otherDeductions: Number(form.otherDeductions || 0),
        notes: form.notes || undefined,
      };
      if (editing) {
        await api.patch(`/payroll/runs/${id}/records/${editing.id}`, payload);
        return;
      }
      await api.post(`/payroll/runs/${id}/records`, { ...payload, employeeId: Number(form.employeeId) });
    },
    onSuccess: async () => {
      toast.success(editing ? 'Payroll line updated and recalculated.' : 'Payroll line added.');
      setModal(null);
      setEditing(null);
      setForm(emptyLine);
      await refresh();
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const deleteLine = useMutation({
    mutationFn: async (record: PayrollRecord) => {
      await api.delete(`/payroll/runs/${id}/records/${record.id}`);
    },
    onSuccess: async () => {
      toast.success('Payroll line removed.');
      setDeletingLine(null);
      await refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const decide = useMutation({
    mutationFn: async () => {
      if (decision === 'Rejected' && !decisionNote.trim()) throw new Error('A reason is required when rejecting a payroll run.');
      await api.post(`/payroll/runs/${id}/decision`, { decision, note: decisionNote || undefined });
    },
    onSuccess: async () => {
      toast.success(decision === 'Approved' ? 'Payroll run approved.' : 'Payroll run rejected and returned to the preparer.');
      setModal(null);
      setDecisionNote('');
      await refresh();
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const pay = useMutation({
    mutationFn: async () => {
      await api.post(`/payroll/runs/${id}/pay`, {
        paymentDate,
        paymentReference: paymentReference || undefined,
      });
    },
    onSuccess: async () => {
      toast.success('Payroll run marked as paid.');
      setModal(null);
      setPaymentReference('');
      await refresh();
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const cancelRun = useMutation({
    mutationFn: async () => {
      await api.post(`/payroll/runs/${id}/cancel`, { note: cancelNote || undefined });
    },
    onSuccess: async () => {
      toast.success('Payroll run cancelled.');
      setModal(null);
      setCancelNote('');
      await refresh();
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const deleteRun = useMutation({
    mutationFn: async () => {
      await api.delete(`/payroll/runs/${id}`);
    },
    onSuccess: async () => {
      toast.success('Payroll run deleted.');
      setDeleting(false);
      await queryClient.invalidateQueries({ queryKey: ['payroll-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['/payroll/runs'] });
      navigate('/payroll');
    },
    onError: (error) => {
      setDeleting(false);
      toast.error(errorMessage(error));
    },
  });

  if (query.isLoading) return <Loader label="Opening payroll run…" />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const run = query.data;
  const records = run.records ?? [];
  const status = String(run.status);
  const editable = ['Draft', 'Rejected'].includes(status);
  const pending = status === 'Pending Approval';
  const approved = status === 'Approved';
  const canDecide = isAdmin && pending && run.createdBy !== user?.id && run.submittedBy !== user?.id;
  const usedEmployees = new Set(records.map((record) => Number(record.employeeId)));
  const employeeOptions = lookups.employees.filter((employee) => !usedEmployees.has(Number(employee.value)));

  const openAdd = () => {
    setEditing(null);
    setForm({ ...emptyLine, basicSalary: '' });
    setFormError('');
    setModal('line');
  };

  const openEdit = (record: PayrollRecord) => {
    setEditing(record);
    setForm({
      employeeId: String(record.employeeId),
      basicSalary: String(record.basicSalary ?? ''),
      allowances: String(record.allowances ?? 0),
      otherDeductions: String(record.otherDeductions ?? 0),
      notes: record.notes ?? '',
    });
    setFormError('');
    setModal('line');
  };

  return (
    <div>
      <PageHeader
        eyebrow="Payroll run"
        title={formatMonth(run.period)}
        subtitle={`${run.totals.employees} employee line(s) · net payable ${formatMoney(run.totals.net)}`}
        actions={
          <>
            <Button variant="ghost" icon={<ChevronLeft size={15} />} onClick={() => navigate('/payroll')}>
              All runs
            </Button>
            {editable ? (
              <>
                <Button
                  variant="ghost"
                  icon={<Sparkles size={15} />}
                  loading={runAction.isPending}
                  onClick={() => runAction.mutate({ path: `/payroll/runs/${id}/generate`, success: 'Employee lines generated from active staff.' })}
                >
                  Generate lines
                </Button>
                <Button
                  variant="ghost"
                  icon={<Calculator size={15} />}
                  loading={runAction.isPending}
                  disabled={records.length === 0}
                  onClick={() => runAction.mutate({ path: `/payroll/runs/${id}/calculate`, success: 'Payroll recalculated.' })}
                >
                  Recalculate
                </Button>
                <Button variant="gold" icon={<Plus size={15} />} onClick={openAdd}>
                  Add line
                </Button>
                <Button
                  variant="primary"
                  icon={<Send size={15} />}
                  loading={runAction.isPending}
                  disabled={records.length === 0}
                  onClick={() => runAction.mutate({ path: `/payroll/runs/${id}/submit`, success: 'Run submitted for approval.' })}
                >
                  Submit for approval
                </Button>
              </>
            ) : null}
            {canDecide ? (
              <>
                <Button variant="gold" icon={<Check size={15} />} onClick={() => { setDecision('Approved'); setDecisionNote(''); setFormError(''); setModal('decision'); }}>
                  Approve
                </Button>
                <Button variant="danger" icon={<X size={15} />} onClick={() => { setDecision('Rejected'); setDecisionNote(''); setFormError(''); setModal('decision'); }}>
                  Reject
                </Button>
              </>
            ) : null}
            {isAdmin && approved ? (
              <Button variant="gold" icon={<Banknote size={15} />} onClick={() => { setPaymentDate(todayISO()); setPaymentReference(''); setFormError(''); setModal('pay'); }}>
                Mark as paid
              </Button>
            ) : null}
            {isAdmin && ['Draft', 'Pending Approval', 'Rejected'].includes(status) ? (
              <Button variant="ghost" icon={<Ban size={15} />} onClick={() => { setCancelNote(''); setFormError(''); setModal('cancel'); }}>
                Cancel
              </Button>
            ) : null}
            {isAdmin && ['Draft', 'Rejected', 'Cancelled'].includes(status) ? (
              <Button variant="ghost" icon={<Trash2 size={15} />} onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
          </>
        }
      />

      <div className="run-banner">
        <div>
          <span className="eyebrow">Status</span>
          <div className="row" style={{ gap: 10, marginTop: 6 }}>
            <StatusBadge status={status} />
            <span className="muted small">
              Prepared by {run.createdByName ?? '—'}
              {run.submittedAt ? ` · submitted ${formatDateTime(run.submittedAt)}` : ''}
            </span>
          </div>
        </div>
        <div className="muted small" style={{ maxWidth: 460 }}>
          {editable
            ? 'Draft lines can be generated from active employees, adjusted, recalculated and submitted for independent approval.'
            : pending
              ? 'Awaiting independent administrator approval. The preparer and submitter cannot approve this run.'
              : approved
                ? 'Approved and locked. Mark as paid once the bank transfer has been executed.'
                : 'This run is locked for record keeping.'}
        </div>
      </div>

      <div className="payroll-summary">
        <div className="payroll-total">
          <small>Employees</small>
          <strong>{run.totals.employees}</strong>
        </div>
        <div className="payroll-total">
          <small>Gross pay</small>
          <strong>{formatMoney(run.totals.gross)}</strong>
        </div>
        <div className="payroll-total">
          <small>Total deductions</small>
          <strong>{formatMoney(run.totals.deductions)}</strong>
        </div>
        <div className="payroll-total">
          <small>Net payable</small>
          <strong>{formatMoney(run.totals.net)}</strong>
        </div>
        <div className="payroll-total">
          <small>Employer NSSF</small>
          <strong>{formatMoney(run.totals.employerNssf)}</strong>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 18 }}>
        <Card>
          <CardHeader title="Approval trail" subtitle="Maker-checker record for this run." />
          <dl className="kv">
            <dt>Prepared by</dt>
            <dd>{run.createdByName ?? '—'}</dd>
            <dt>Submitted by</dt>
            <dd>
              {run.submittedByName ?? '—'}
              {run.submittedAt ? <span className="muted small"> · {formatDateTime(run.submittedAt)}</span> : null}
            </dd>
            <dt>Approved by</dt>
            <dd>
              {run.approvedByName ?? '—'}
              {run.approvedAt ? <span className="muted small"> · {formatDateTime(run.approvedAt)}</span> : null}
            </dd>
            <dt>Payment</dt>
            <dd>
              {run.paymentDate ? `${run.paymentDate}${run.paymentReference ? ` · ${run.paymentReference}` : ''}` : 'Not yet paid'}
            </dd>
            <dt>Notes</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{run.notes ?? '—'}</dd>
            <dt>Approval note</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{run.approvalNote ?? '—'}</dd>
          </dl>
        </Card>

        <Card tone="gold">
          <CardHeader title="Statutory basis" subtitle="Applied to every line when generating or recalculating." />
          <div className="report-totals">
            <div className="report-total">
              <small>PAYE</small>
              <strong>URA bands</strong>
            </div>
            <div className="report-total">
              <small>NSSF employee</small>
              <strong>{lookups.payroll?.nssfEmployeeRate ?? 5}%</strong>
            </div>
            <div className="report-total">
              <small>NSSF employer</small>
              <strong>{lookups.payroll?.nssfEmployerRate ?? 10}%</strong>
            </div>
          </div>
          <p className="muted small">
            Gross pay is basic salary plus allowances. Net pay is gross less PAYE, employee NSSF and other deductions. Employer NSSF is an additional
            company cost and is not deducted from staff.
          </p>
          <Badge tone="gold">{lookups.payroll?.currency ?? lookups.currency}</Badge>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Employee lines"
          subtitle={records.length ? `${records.length} line(s) calculated for this period.` : 'Generate lines from active employees or add them manually.'}
          action={
            editable ? (
              <Button variant="ghost" size="sm" icon={<Plus size={14} />} onClick={openAdd}>
                Add line
              </Button>
            ) : undefined
          }
        />
        <DataTable<PayrollRecord>
          columns={[
            {
              key: 'employee',
              header: 'Employee',
              render: (row) => (
                <div>
                  <strong>{row.employeeName}</strong>
                  <div className="sub-cell">{[row.employeeNo, row.position].filter(Boolean).join(' · ') || '—'}</div>
                </div>
              ),
            },
            { key: 'serviceName', header: 'Service', render: (row) => row.serviceName ?? '—' },
            { key: 'basicSalary', header: 'Basic', align: 'right', render: (row) => <span className="record-amount">{formatMoney(row.basicSalary)}</span> },
            { key: 'allowances', header: 'Allowances', align: 'right', render: (row) => <span className="record-amount">{formatMoney(row.allowances)}</span> },
            { key: 'grossPay', header: 'Gross', align: 'right', render: (row) => <span className="record-amount">{formatMoney(row.grossPay)}</span> },
            { key: 'paye', header: 'PAYE', align: 'right', render: (row) => <span className="record-amount">{formatMoney(row.paye)}</span> },
            { key: 'employeeNssf', header: 'NSSF', align: 'right', render: (row) => <span className="record-amount">{formatMoney(row.employeeNssf)}</span> },
            { key: 'otherDeductions', header: 'Other', align: 'right', render: (row) => <span className="record-amount">{formatMoney(row.otherDeductions)}</span> },
            {
              key: 'totalDeductions',
              header: 'Deductions',
              align: 'right',
              render: (row) => <span className="record-amount">{formatMoney(row.totalDeductions)}</span>,
            },
            {
              key: 'netPay',
              header: 'Net pay',
              align: 'right',
              render: (row) => <strong className="record-amount">{formatMoney(row.netPay)}</strong>,
            },
          ]}
          rows={records}
          emptyTitle="No employee lines yet"
          emptyDescription="Generate lines from active employees with a base salary, or add a line manually."
          actions={(row) => (
            <>
              <Link
                to={`/print/payslip/${id}/${row.id}`}
                target="_blank"
                rel="noreferrer"
                className="icon-btn"
                title="Open payslip"
                aria-label="Open payslip"
              >
                <Printer size={15} />
              </Link>
              {editable ? (
                <>
                  <button type="button" className="icon-btn" title="Edit line" aria-label="Edit line" onClick={() => openEdit(row)}>
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Remove line"
                    aria-label="Remove line"
                    onClick={() => setDeletingLine(row)}
                  >
                    <Trash2 size={15} />
                  </button>
                </>
              ) : null}
            </>
          )}
        />
      </Card>

      <Modal
        open={modal === 'line'}
        title={editing ? 'Edit payroll line' : 'Add payroll line'}
        subtitle="Statutory deductions are recalculated automatically from gross pay."
        onClose={() => {
          setModal(null);
          setEditing(null);
          setForm(emptyLine);
        }}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setModal(null);
                setEditing(null);
                setForm(emptyLine);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="gold"
              loading={saveLine.isPending}
              onClick={() => {
                setFormError('');
                saveLine.mutate();
              }}
            >
              {editing ? 'Save line' : 'Add line'}
            </Button>
          </>
        }
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            saveLine.mutate();
          }}
        >
          {editing ? (
            <Field label="Employee" className="span-2">
              <input className="input" value={editing.employeeName} disabled />
            </Field>
          ) : (
            <Field label="Employee" required className="span-2">
              <select className="select" value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })}>
                <option value="">Select an employee…</option>
                {employeeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Basic salary" required hint={`In ${lookups.payroll?.currency ?? lookups.currency}.`}>
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={form.basicSalary}
              onChange={(event) => setForm({ ...form, basicSalary: event.target.value })}
            />
          </Field>
          <Field label="Allowances">
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={form.allowances}
              onChange={(event) => setForm({ ...form, allowances: event.target.value })}
            />
          </Field>
          <Field label="Other deductions" hint="Advances, welfare, loans, etc.">
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={form.otherDeductions}
              onChange={(event) => setForm({ ...form, otherDeductions: event.target.value })}
            />
          </Field>
          <Field label="Notes">
            <input className="input" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          {formError ? <p className="form-error span-2">{formError}</p> : null}
        </form>
      </Modal>

      <Modal
        open={modal === 'decision'}
        title={decision === 'Approved' ? 'Approve payroll run' : 'Reject payroll run'}
        subtitle={
          decision === 'Approved'
            ? 'Approval locks this run. Payment can be recorded afterwards.'
            : 'The run returns to the preparer for correction.'
        }
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button
              variant={decision === 'Approved' ? 'gold' : 'danger'}
              loading={decide.isPending}
              onClick={() => {
                setFormError('');
                decide.mutate();
              }}
            >
              {decision === 'Approved' ? 'Approve run' : 'Reject run'}
            </Button>
          </>
        }
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            decide.mutate();
          }}
        >
          <Field
            label={decision === 'Approved' ? 'Approval note' : 'Reason for rejection'}
            required={decision === 'Rejected'}
            className="span-2"
          >
            <textarea
              className="textarea"
              rows={4}
              value={decisionNote}
              onChange={(event) => setDecisionNote(event.target.value)}
              placeholder={decision === 'Approved' ? 'Optional note for the audit trail.' : 'Explain what must be corrected.'}
            />
          </Field>
          {formError ? <p className="form-error span-2">{formError}</p> : null}
        </form>
      </Modal>

      <Modal
        open={modal === 'pay'}
        title="Record payment"
        subtitle={`Net payable ${formatMoney(run.totals.net)}`}
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button
              variant="gold"
              loading={pay.isPending}
              onClick={() => {
                setFormError('');
                pay.mutate();
              }}
            >
              Mark as paid
            </Button>
          </>
        }
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            pay.mutate();
          }}
        >
          <Field label="Payment date" required>
            <input className="input" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
          </Field>
          <Field label="Payment reference">
            <input className="input" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Bank batch or cheque number" />
          </Field>
          {formError ? <p className="form-error span-2">{formError}</p> : null}
        </form>
      </Modal>

      <Modal
        open={modal === 'cancel'}
        title="Cancel payroll run"
        subtitle="Cancellation is recorded in the audit trail and the run becomes read-only."
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>
              Keep run
            </Button>
            <Button
              variant="danger"
              loading={cancelRun.isPending}
              onClick={() => {
                setFormError('');
                cancelRun.mutate();
              }}
            >
              Cancel run
            </Button>
          </>
        }
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            cancelRun.mutate();
          }}
        >
          <Field label="Reason" className="span-2">
            <textarea className="textarea" rows={3} value={cancelNote} onChange={(event) => setCancelNote(event.target.value)} />
          </Field>
          {formError ? <p className="form-error span-2">{formError}</p> : null}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingLine)}
        title="Remove payroll line"
        message={`Remove ${deletingLine?.employeeName ?? 'this employee'} from this payroll run? The run totals will be recalculated.`}
        confirmLabel="Remove line"
        busy={deleteLine.isPending}
        onCancel={() => setDeletingLine(null)}
        onConfirm={() => deletingLine && deleteLine.mutate(deletingLine)}
      />

      <ConfirmDialog
        open={deleting}
        title="Delete payroll run"
        message={`Delete the ${formatMonth(run.period)} payroll run and all of its employee lines? This cannot be undone.`}
        confirmLabel="Delete run"
        busy={deleteRun.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => deleteRun.mutate()}
      />
    </div>
  );
}
