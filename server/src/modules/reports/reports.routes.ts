import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { round2, toCsv } from '../../lib/http';
import { parseJson } from '../../lib/json';
import { parseQuery } from '../../lib/validation';
import { startOfWeek } from '../../lib/week';
import { requireAuth, requireManager } from '../../middleware/auth.middleware';
import { buildWeeklySummaries } from '../checklists/checklists.service';

export const reportsRouter = Router();
reportsRouter.use(requireAuth, requireManager);

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);
const yearStart = (): string => `${new Date().getUTCFullYear()}-01-01`;
const today = (): string => isoDate(new Date());

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= daysInMonth[month - 1]!;
}, 'Enter a real calendar date.');

const rangeSchema = z.object({
  from: calendarDate.optional(),
  to: calendarDate.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: 'The end date cannot be before the start date.',
  path: ['to'],
});

function resolveRange(query: unknown): { from: string; to: string } {
  const parsed = parseQuery(rangeSchema, query);
  return { from: parsed.from ?? yearStart(), to: parsed.to ?? today() };
}

reportsRouter.get(
  '/financial',
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query);
    const base = () =>
      db('finance_transactions')
        .where({ approval_status: 'Approved' })
        .whereNot({ status: 'Void' })
        .whereBetween('txn_date', [from, to]);

    const [monthly, categories, totals] = await Promise.all([
      base()
        .select(db.raw("DATE_FORMAT(txn_date, '%Y-%m') as month"), 'txn_type')
        .sum({ total: 'amount' })
        .groupByRaw("DATE_FORMAT(txn_date, '%Y-%m'), txn_type")
        .orderBy('month'),
      base()
        .select('txn_type', db.raw("COALESCE(category, 'Uncategorised') as category"))
        .sum({ total: 'amount' })
        .groupByRaw("txn_type, COALESCE(category, 'Uncategorised')")
        .orderBy('total', 'desc'),
      base().select('txn_type').sum({ total: 'amount' }).groupBy('txn_type'),
    ]);

    const income = Number((totals as { txn_type: string; total: string }[]).find((row) => row.txn_type === 'Income')?.total ?? 0);
    const expenses = Number((totals as { txn_type: string; total: string }[]).find((row) => row.txn_type === 'Expense')?.total ?? 0);

    res.json({
      data: {
        from,
        to,
        totals: { income: round2(income), expenses: round2(expenses), net: round2(income - expenses) },
        monthly: (monthly as { month: string; txn_type: string; total: string }[]).reduce<
          { month: string; income: number; expenses: number }[]
        >((list, row) => {
          let entry = list.find((item) => item.month === row.month);
          if (!entry) {
            entry = { month: row.month, income: 0, expenses: 0 };
            list.push(entry);
          }
          if (row.txn_type === 'Income') entry.income = round2(Number(row.total));
          else entry.expenses = round2(Number(row.total));
          return list;
        }, []),
        categories: (categories as { txn_type: string; category: string; total: string }[]).map((row) => ({
          type: row.txn_type,
          category: row.category,
          total: round2(Number(row.total)),
        })),
      },
    });
  }),
);

reportsRouter.get(
  '/projects',
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query);
    const rows = await db('projects as p')
      .leftJoin('clients as c', 'c.id', 'p.client_id')
      .leftJoin('services as s', 's.id', 'p.service_id')
      .select(
        'p.id',
        'p.project_code',
        'p.name',
        'p.budget',
        'p.status',
        'p.start_date',
        'p.due_date',
        'c.name as client_name',
        's.name as service_name',
      )
      .select(
        db.raw(
          `COALESCE((SELECT SUM(f.amount) FROM finance_transactions f WHERE f.project_id = p.id AND f.txn_type = 'Income' AND f.approval_status = 'Approved' AND f.txn_date BETWEEN ? AND ?), 0) as actual_income`,
          [from, to],
        ),
        db.raw(
          `COALESCE((SELECT SUM(f.amount) FROM finance_transactions f WHERE f.project_id = p.id AND f.txn_type = 'Expense' AND f.approval_status = 'Approved' AND f.txn_date BETWEEN ? AND ?), 0) as actual_expenses`,
          [from, to],
        ),
        db.raw(
          `COALESCE((SELECT SUM(i.amount) FROM invoices i WHERE i.project_id = p.id AND i.status <> 'Void'), 0) as invoiced_amount`,
        ),
      )
      .orderBy('p.name');

    const data = (rows as Record<string, unknown>[]).map((row) => {
      const budget = Number(row.budget ?? 0);
      const income = round2(Number(row.actual_income ?? 0));
      const expenses = round2(Number(row.actual_expenses ?? 0));
      return {
        id: Number(row.id),
        projectCode: row.project_code,
        name: row.name,
        clientName: row.client_name,
        serviceName: row.service_name,
        status: row.status,
        startDate: row.start_date,
        dueDate: row.due_date,
        budget,
        actualIncome: income,
        actualExpenses: expenses,
        recordedMargin: round2(income - expenses),
        invoicedAmount: round2(Number(row.invoiced_amount ?? 0)),
        budgetVariance: round2(budget - expenses),
        budgetUtilization: budget > 0 ? round2((expenses / budget) * 100) : null,
      };
    });
    res.json({ data: { from, to, projects: data } });
  }),
);

reportsRouter.get(
  '/outstanding',
  asyncHandler(async (_req, res) => {
    const rows = (await db('invoices as i')
      .leftJoin('clients as c', 'c.id', 'i.client_id')
      .select(
        'i.id',
        'i.invoice_number',
        'i.client_name',
        'i.issue_date',
        'i.due_date',
        'i.amount',
        'i.amount_received',
        'i.balance_due',
        'i.status',
        'c.name as client_record_name',
        db.raw(`CASE WHEN i.status IN ('Paid', 'Void', 'Draft') THEN 0 ELSE GREATEST(DATEDIFF(CURDATE(), i.due_date), 0) END as days_overdue`),
      )
      .whereRaw('i.balance_due > 0')
      .whereNotIn('i.status', ['Draft', 'Paid', 'Void'])
      .orderBy('i.due_date')) as unknown as Array<Record<string, unknown>>;

    const buckets = [
      { label: 'Current', min: 0, max: 0 },
      { label: '1-30 days', min: 1, max: 30 },
      { label: '31-60 days', min: 31, max: 60 },
      { label: '61-90 days', min: 61, max: 90 },
      { label: '90+ days', min: 91, max: Number.POSITIVE_INFINITY },
    ].map((bucket) => {
      const items = rows.filter((row) => {
        const days = Number(row.days_overdue ?? 0);
        return days >= bucket.min && days <= bucket.max;
      });
      return {
        label: bucket.label,
        count: items.length,
        total: round2(items.reduce((sum, row) => sum + Number(row.balance_due ?? 0), 0)),
      };
    });

    res.json({
      data: {
        invoices: rows.map((row) => ({
          id: Number(row.id),
          invoiceNumber: row.invoice_number,
          clientName: row.client_name,
          issueDate: row.issue_date,
          dueDate: row.due_date,
          amount: Number(row.amount),
          amountReceived: Number(row.amount_received),
          balanceDue: Number(row.balance_due),
          status: row.status,
          daysOverdue: Number(row.days_overdue ?? 0),
        })),
        buckets,
        total: round2(rows.reduce((sum, row) => sum + Number(row.balance_due ?? 0), 0)),
      },
    });
  }),
);

reportsRouter.get(
  '/payroll',
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query);
    const rows = await db('payroll_runs as r')
      .leftJoin('payroll_records as pr', 'pr.run_id', 'r.id')
      .whereRaw('STR_TO_DATE(CONCAT(r.period, "-01"), "%Y-%m-%d") BETWEEN ? AND ?', [from, to])
      .select('r.id', 'r.period', 'r.status', 'r.payment_date')
      .count({ employees: 'pr.id' })
      .sum({ gross: 'pr.gross_pay', deductions: 'pr.total_deductions', net: 'pr.net_pay', employerNssf: 'pr.employer_nssf' })
      .groupBy('r.id', 'r.period', 'r.status', 'r.payment_date')
      .orderBy('r.period', 'desc');
    res.json({
      data: (rows as Record<string, unknown>[]).map((row) => ({
        id: Number(row.id),
        period: row.period,
        status: row.status,
        paymentDate: row.payment_date,
        employees: Number(row.employees ?? 0),
        gross: round2(Number(row.gross ?? 0)),
        deductions: round2(Number(row.deductions ?? 0)),
        net: round2(Number(row.net ?? 0)),
        employerNssf: round2(Number(row.employerNssf ?? 0)),
      })),
    });
  }),
);

reportsRouter.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query);
    const rows = (await db('attendance_records as a')
      .join('employees as e', 'e.id', 'a.employee_id')
      .leftJoin('services as s', 's.id', 'e.service_id')
      .whereBetween('a.attendance_date', [from, to])
      .groupBy('e.id', 'e.full_name', 'e.employee_no', 's.name')
      .select('e.id', 'e.full_name', 'e.employee_no', 's.name as service_name')
      .count({ days: 'a.id' })
      .sum({
        present: db.raw("CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END"),
        late: db.raw("CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END"),
        absent: db.raw("CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END"),
        remote: db.raw("CASE WHEN a.status = 'Remote' THEN 1 ELSE 0 END"),
      })
      .orderBy('e.full_name')) as unknown as Array<Record<string, unknown>>;
    res.json({
      data: {
        from,
        to,
        employees: rows.map((row) => ({
          employeeId: Number(row.id),
          employeeNo: row.employee_no,
          employeeName: row.full_name,
          serviceName: row.service_name,
          days: Number(row.days ?? 0),
          present: Number(row.present ?? 0),
          late: Number(row.late ?? 0),
          absent: Number(row.absent ?? 0),
          remote: Number(row.remote ?? 0),
        })),
      },
    });
  }),
);

reportsRouter.get(
  '/export',
  asyncHandler(async (req, res) => {
    const type = String(req.query.type ?? 'finance');
    const { from, to } = resolveRange(req.query);
    let headers: string[] = [];
    let rows: unknown[][] = [];

    if (type === 'finance') {
      const records = await db('finance_transactions')
        .where({ approval_status: 'Approved' })
        .whereBetween('txn_date', [from, to])
        .orderBy('txn_date');
      headers = ['Date', 'Type', 'Reference', 'Description', 'Category', 'Counterparty', 'Amount', 'Status'];
      rows = records.map((record) => [
        record.txn_date,
        record.txn_type,
        record.reference,
        record.description,
        record.category,
        record.counterparty,
        record.amount,
        record.status,
      ]);
    } else if (type === 'invoices') {
      const records = await db('invoices').whereBetween('issue_date', [from, to]).orderBy('issue_date');
      headers = ['Invoice', 'Client', 'Issued', 'Due', 'Amount', 'Received', 'Balance', 'Status'];
      rows = records.map((record) => [
        record.invoice_number,
        record.client_name,
        record.issue_date,
        record.due_date,
        record.amount,
        record.amount_received,
        record.balance_due,
        record.status,
      ]);
    } else if (type === 'payroll') {
      const records = (await db('payroll_runs as r')
        .leftJoin('payroll_records as pr', 'pr.run_id', 'r.id')
        .whereRaw('STR_TO_DATE(CONCAT(r.period, "-01"), "%Y-%m-%d") BETWEEN ? AND ?', [from, to])
        .select('r.period', 'r.status')
        .count({ employees: 'pr.id' })
        .sum({ gross: 'pr.gross_pay', deductions: 'pr.total_deductions', net: 'pr.net_pay' })
        .groupBy('r.id')
        .orderBy('r.period', 'desc')) as unknown as Array<Record<string, unknown>>;
      headers = ['Period', 'Status', 'Employees', 'Gross', 'Deductions', 'Net'];
      rows = records.map((record) => [record.period, record.status, record.employees, record.gross, record.deductions, record.net]);
    } else if (type === 'attendance') {
      const records = await db('attendance_records as a')
        .join('employees as e', 'e.id', 'a.employee_id')
        .whereBetween('a.attendance_date', [from, to])
        .orderBy(['a.attendance_date', 'e.full_name']);
      headers = ['Date', 'Employee', 'Status', 'Check in', 'Check out', 'Notes'];
      rows = records.map((record) => [
        record.attendance_date,
        record.full_name,
        record.status,
        record.check_in,
        record.check_out,
        record.notes,
      ]);
    } else if (type === 'checklist') {
      const records = (await db('submissions as s')
        .join('services as sv', 'sv.id', 's.service_id')
        .leftJoin('users as u', 'u.id', 's.prepared_by')
        .where({ 's.report_type': 'daily' })
        .whereBetween('s.submission_date', [from, to])
        .orderBy(['s.submission_date', 'u.full_name'])
        .select(
          's.submission_date',
          's.service_id',
          's.status',
          's.progress_percent',
          's.finance_progress_percent',
          's.briefing',
          's.submitted_at',
          'sv.name as service_name',
          'u.full_name as staff_name',
        )) as unknown as Array<Record<string, unknown>>;
      headers = ['Date', 'Staff', 'Service', 'Status', 'Progress %', 'Finance %', 'Blockers', 'Client waiting', 'Submitted at'];
      rows = records.map((record) => {
        const briefing = parseJson<Record<string, unknown>>(record.briefing, {});
        return [
          record.submission_date,
          record.staff_name,
          record.service_name,
          record.status,
          record.progress_percent,
          record.finance_progress_percent,
          briefing.blockers ?? '',
          briefing.client ?? '',
          record.submitted_at,
        ];
      });
    } else if (type === 'weekly-checklists') {
      const summaries = await buildWeeklySummaries(from, to);
      headers = ['Week starting', 'Week ending', 'Staff', 'Category', 'Services', 'Days submitted', 'Days expected', 'Completion', 'Status', 'Blockers', 'Clients waiting'];
      rows = summaries.flatMap((summary) => summary.staff.map((member) => [
        summary.weekStart,
        summary.weekEnd,
        member.fullName,
        member.staffCategory ?? '',
        member.services.map((service) => service.name).join('; '),
        member.submittedDays,
        member.expectedDays,
        member.completion,
        member.status,
        member.blockers.map((entry) => `${entry.date}: ${entry.text}`).join(' | '),
        member.clientsWaiting.map((entry) => `${entry.date}: ${entry.text}`).join(' | '),
      ]));
    } else {
      res.status(400).json({ error: 'Unknown export type.' });
      return;
    }

    const csv = toCsv(headers, rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="630motions-${type}-${today()}.csv"`);
    res.send(`\uFEFF${csv}`);
  }),
);
