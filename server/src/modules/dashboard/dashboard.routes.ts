import { Router } from 'express';
import { db } from '../../db/knex';
import { asyncHandler } from '../../lib/async-handler';
import { round2 } from '../../lib/http';
import { currentWeekStart, endOfWeek, isoDate } from '../../lib/week';
import { requireAuth } from '../../middleware/auth.middleware';
import { isManager } from '../../types/auth';
import { scopedToServices } from '../resources/helpers';
import { getCompanySettings } from '../settings/settings.service';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

function monthBounds(): { start: string; end: string } {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  return { start: isoDate(start), end: isoDate(end) };
}

function trendMonths(count: number): { key: string; label: string }[] {
  const now = new Date();
  const months: { key: string; label: string }[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1));
    months.push({
      key: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
      label: date.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
    });
  }
  return months;
}

const countOf = async (builder: import('knex').Knex.QueryBuilder): Promise<number> => {
  const [row] = (await builder.count({ count: '*' })) as unknown as [{ count: string }];
  return Number(row?.count ?? 0);
};

dashboardRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const manager = isManager(user);
    const today = isoDate(new Date());
    const weekStart = currentWeekStart();
    const { start, end } = monthBounds();
    const company = await getCompanySettings();

    const scopedServices = manager ? null : user.serviceIds;
    const staffRows = manager
      ? await db('users').where({ role: 'staff', status: 'active' }).orderBy('full_name').select('id', 'full_name', 'staff_category')
      : [];
    const staffIds = (staffRows as { id: number }[]).map((member) => member.id);
    const staffScopes = manager && staffIds.length
      ? await db('user_services').whereIn('user_id', staffIds).select('user_id', 'service_id')
      : [];
    const scopesByStaff = new Map<number, string[]>();
    for (const scope of staffScopes as { user_id: number; service_id: string }[]) {
      const ids = scopesByStaff.get(scope.user_id) ?? [];
      ids.push(scope.service_id);
      scopesByStaff.set(scope.user_id, ids);
    }

    const [
      activeClients,
      activeProjects,
      employees,
      taskRows,
      myTasks,
      outstandingInvoices,
      checklistSubmissions,
      services,
      latestRun,
      financeRows,
      trendRows,
      hires,
      activity,
      attendanceToday,
    ] = await Promise.all([
      countOf(db('clients').where({ status: 'Active' })),
      countOf(
        db('projects')
          .whereIn('status', ['Planning', 'In Progress'])
          .modify((query) => {
            if (!manager) scopedToServices(query, 'service_id', user.serviceIds);
          }),
      ),
      countOf(db('employees').whereIn('employment_status', ['Active', 'On Leave', 'Contract'])),
      db('tasks')
        .select('status')
        .count({ count: '*' })
        .groupBy('status')
        .modify((query) => {
          if (!manager) query.where({ assignee_user_id: user.id });
        }),
      db('tasks')
        .where({ assignee_user_id: user.id })
        .whereNot({ status: 'Completed' })
        .orderBy([
          { column: 'priority', order: 'desc' },
          { column: 'due_date', order: 'asc' },
        ])
        .limit(6)
        .select('id', 'title', 'status', 'priority', 'due_date', 'service_id'),
      invoicesOutstanding(today),
      db('submissions as s')
        .join('services as sv', 'sv.id', 's.service_id')
        .where({ 's.report_type': 'daily', 's.submission_date': today })
        .modify((query) => {
          if (manager) {
            if (staffIds.length) query.whereIn('s.prepared_by', staffIds);
            else query.whereRaw('1 = 0');
          } else {
            query.where({ 's.prepared_by': user.id }).whereIn('s.service_id', user.serviceIds);
          }
        })
        .select('s.id', 's.service_id', 's.prepared_by', 's.status', 's.progress_percent', 's.finance_progress_percent', 's.submitted_at'),
      db('services')
        .modify((query) => {
          if (scopedServices) query.whereIn('id', scopedServices);
        })
        .orderBy('display_order'),
      manager ? db('payroll_runs').orderBy([{ column: 'period', order: 'desc' }]).first() : Promise.resolve(null),
      manager
        ? db('finance_transactions')
            .where({ approval_status: 'Approved' })
            .whereNot({ status: 'Void' })
            .whereBetween('txn_date', [start, end])
            .select('txn_type')
            .sum({ total: 'amount' })
            .groupBy('txn_type')
        : Promise.resolve([]),
      manager ? financeTrendRows() : Promise.resolve([]),
      db('equipment_hires as h')
        .leftJoin('inventory_items as i', 'i.id', 'h.asset_id')
        .whereIn('h.status', ['Reserved', 'Issued'])
        .where('h.end_date', '>=', today)
        .orderBy('h.end_date', 'asc')
        .limit(5)
        .select('h.id', 'h.hire_number', 'h.client_name', 'h.start_date', 'h.end_date', 'h.status', 'i.name as asset_name'),
      manager ? db('audit_events').orderBy('occurred_at', 'desc').limit(8) : Promise.resolve([]),
      db('attendance_records')
        .where({ attendance_date: today })
        .modify((query) => {
          query.where({ user_id: user.id });
        })
        .first(),
    ]);

    const dailySubmissions = checklistSubmissions as {
      service_id: string;
      prepared_by: number;
      status: string;
      progress_percent: number;
      finance_progress_percent: number;
      submitted_at: string | null;
    }[];
    const submissionByService = new Map(dailySubmissions.map((row) => [row.service_id, row]));
    const checklistServices = (services as { id: string; name: string; accent: string }[]).map((service) => {
      const submission = submissionByService.get(service.id);
      return {
        id: service.id,
        name: service.name,
        accent: service.accent,
        status: submission?.status ?? 'missing',
        progress: Number(submission?.progress_percent ?? 0),
        financeProgress: Number(submission?.finance_progress_percent ?? 0),
        submittedAt: submission?.submitted_at ?? null,
      };
    });
    const checklistStaff = (staffRows as { id: number; full_name: string; staff_category: 'partnership' | 'business_development' | null }[]).map((member) => {
      const assigned = scopesByStaff.get(member.id) ?? [];
      const submissions = dailySubmissions.filter((row) => row.prepared_by === member.id);
      const submitted = assigned.filter((serviceId) => submissions.some((row) => row.service_id === serviceId && row.status === 'submitted')).length;
      const hasDraft = submissions.some((row) => row.status === 'draft');
      return {
        id: member.id,
        fullName: member.full_name,
        staffCategory: member.staff_category,
        serviceIds: assigned,
        submitted,
        total: assigned.length,
        status: !assigned.length ? 'unassigned' : submitted === assigned.length ? 'submitted' : submissions.length ? 'draft' : 'missing',
      };
    });
    const checklistSubmitted = manager
      ? checklistStaff.reduce((sum, member) => sum + member.submitted, 0)
      : checklistServices.filter((service) => service.status === 'submitted').length;
    const checklistTotal = manager
      ? checklistStaff.reduce((sum, member) => sum + member.total, 0)
      : checklistServices.length;

    const taskBreakdown = ['Pending', 'In Progress', 'Completed', 'Blocked'].map((status) => ({
      status,
      count: Number((taskRows as { status: string; count: string }[]).find((row) => row.status === status)?.count ?? 0),
    }));
    const openTasks = taskBreakdown.filter((row) => row.status !== 'Completed').reduce((sum, row) => sum + row.count, 0);

    const income = Number((financeRows as { txn_type: string; total: string }[]).find((row) => row.txn_type === 'Income')?.total ?? 0);
    const expenses = Number((financeRows as { txn_type: string; total: string }[]).find((row) => row.txn_type === 'Expense')?.total ?? 0);

    const months = trendMonths(6);
    const financeTrend = months.map((month) => {
      const incomeRow = (trendRows as { month: string; txn_type: string; total: string }[]).find(
        (row) => row.month === month.key && row.txn_type === 'Income',
      );
      const expenseRow = (trendRows as { month: string; txn_type: string; total: string }[]).find(
        (row) => row.month === month.key && row.txn_type === 'Expense',
      );
      return {
        month: month.key,
        label: month.label,
        income: round2(Number(incomeRow?.total ?? 0)),
        expenses: round2(Number(expenseRow?.total ?? 0)),
      };
    });

    res.json({
      data: {
        generatedAt: new Date().toISOString(),
        currency: company.currency,
        companyName: company.name,
        scope: { manager, role: user.role, services: user.serviceIds },
        stats: {
          activeClients,
          activeProjects,
          employees,
          openTasks,
          overdueTasks: await countOf(
            db('tasks')
              .whereNot({ status: 'Completed' })
              .whereNotNull('due_date')
              .where('due_date', '<', today)
              .modify((query) => {
                if (!manager) query.where({ assignee_user_id: user.id });
              }),
          ),
          monthIncome: manager ? round2(income) : null,
          monthExpenses: manager ? round2(expenses) : null,
          monthNet: manager ? round2(income - expenses) : null,
          outstanding: manager ? outstandingInvoices : null,
        },
        taskBreakdown,
        financeTrend: manager ? financeTrend : [],
        myTasks: myTasks.map((task) => ({
          id: Number(task.id),
          title: task.title,
          status: task.status,
          priority: task.priority,
          dueDate: task.due_date,
          serviceId: task.service_id,
        })),
        checklist: {
          date: today,
          weekStart,
          weekEnd: endOfWeek(weekStart),
          services: checklistServices,
          staff: checklistStaff,
          submitted: checklistSubmitted,
          total: checklistTotal,
        },
        payroll: manager && latestRun
          ? {
              id: Number(latestRun.id),
              period: latestRun.period,
              status: latestRun.status,
              approvedAt: latestRun.approved_at,
              paymentDate: latestRun.payment_date,
            }
          : null,
        upcomingHires: (hires as Record<string, unknown>[]).map((row) => ({
          id: Number(row.id),
          hireNumber: row.hire_number,
          clientName: row.client_name,
          assetName: row.asset_name,
          startDate: row.start_date,
          endDate: row.end_date,
          status: row.status,
        })),
        recentActivity: (activity as Record<string, unknown>[]).map((row) => ({
          id: Number(row.id),
          action: row.action,
          actor: row.actor_username,
          occurredAt: row.occurred_at,
          entityType: row.entity_type,
          entityId: row.entity_id,
        })),
        attendanceToday: attendanceToday
          ? {
              status: attendanceToday.status,
              checkIn: attendanceToday.check_in,
              checkOut: attendanceToday.check_out,
            }
          : null,
      },
    });
  }),
);

function financeTrendRows() {
  const months = trendMonths(6);
  const from = `${months[0]!.key}-01`;
  return db('finance_transactions')
    .where({ approval_status: 'Approved' })
    .whereNot({ status: 'Void' })
    .where('txn_date', '>=', from)
    .select(db.raw("DATE_FORMAT(txn_date, '%Y-%m') as month"), 'txn_type')
    .sum({ total: 'amount' })
    .groupByRaw("DATE_FORMAT(txn_date, '%Y-%m'), txn_type");
}

async function invoicesOutstanding(today: string) {
  const [row] = (await db('invoices')
    .whereNotIn('status', ['Draft', 'Paid', 'Void'])
    .whereRaw('balance_due > 0')
    .sum({ total: 'balance_due' })
    .count({ count: 'id' })) as unknown as [{ total: string | null; count: string }];
  const [overdue] = (await db('invoices')
    .whereNotIn('status', ['Draft', 'Paid', 'Void'])
    .whereRaw('balance_due > 0')
    .where('due_date', '<', today)
    .count({ count: 'id' })) as unknown as [{ count: string }];
  return {
    total: round2(Number(row?.total ?? 0)),
    count: Number(row?.count ?? 0),
    overdueCount: Number(overdue?.count ?? 0),
  };
}
