import type { Knex } from 'knex';
import { db } from '../../db/knex';
import { parseJson } from '../../lib/json';
import { endOfWeek, isoDate, startOfWeek, workingWeekDates } from '../../lib/week';
import { notifyManagers } from '../notifications/notifications.service';

interface StaffRow {
  id: number;
  role: 'staff';
  status: 'active';
  full_name: string;
  username: string;
  staff_category: 'partnership' | 'business_development' | null;
}

interface DailyRow {
  id: number;
  report_type: 'daily';
  service_id: string;
  week_start: string;
  submission_date: string;
  status: 'draft' | 'submitted';
  prepared_by: number;
  prepared_name: string;
  briefing: unknown;
  notes: string | null;
  progress_percent: number;
  finance_progress_percent: number;
  submitted_at: string | null;
}

export interface WeeklyChecklistSummary {
  weekStart: string;
  weekEnd: string;
  generatedAt: string;
  totals: {
    staff: number;
    complete: number;
    partial: number;
    missing: number;
    unassigned: number;
    submittedDays: number;
    expectedDays: number;
  };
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
    days: Array<{
      date: string;
      expected: boolean;
      status: 'submitted' | 'draft' | 'missing' | 'upcoming' | 'unassigned';
      submitted: number;
      total: number;
      items: Array<{
        id: number | null;
        serviceId: string;
        serviceName: string;
        status: 'draft' | 'submitted' | 'missing';
        progress: number;
        financeProgress: number;
        briefing: Record<string, string>;
        notes: string;
        submittedAt: string | null;
      }>;
    }>;
  }>;
}

function meaningful(value: string): boolean {
  return !['', 'none', 'no', 'n/a', 'na', 'not applicable', 'nothing'].includes(value.trim().toLowerCase());
}

function weekStarts(from: string, to: string): string[] {
  const first = startOfWeek(from);
  const last = startOfWeek(to);
  if (last < first) return [];
  const starts: string[] = [];
  for (let cursor = first; cursor <= last; cursor = isoDate(new Date(Date.parse(`${cursor}T00:00:00Z`) + 7 * 86_400_000))) {
    starts.push(cursor);
  }
  return starts;
}

export async function buildWeeklySummaries(from: string, to: string): Promise<WeeklyChecklistSummary[]> {
  const weeks = weekStarts(from, to);
  if (!weeks.length) return [];

  const staff = await db<StaffRow>('users')
    .where({ role: 'staff', status: 'active' })
    .orderBy('full_name')
    .select('id', 'full_name', 'username', 'staff_category');
  if (!staff.length) {
    return weeks.map((weekStart) => ({
      weekStart,
      weekEnd: endOfWeek(weekStart),
      generatedAt: new Date().toISOString(),
      totals: { staff: 0, complete: 0, partial: 0, missing: 0, unassigned: 0, submittedDays: 0, expectedDays: 0 },
      staff: [],
    }));
  }

  const staffIds = staff.map((member) => member.id);
  const [scopes, services, submissions] = await Promise.all([
    db('user_services').whereIn('user_id', staffIds).select('user_id', 'service_id'),
    db('services').orderBy('display_order').select('id', 'name'),
    db<DailyRow>('submissions')
      .where({ report_type: 'daily' })
      .whereIn('prepared_by', staffIds)
      .whereBetween('week_start', [weeks[0]!, weeks[weeks.length - 1]!])
      .select(
        'id',
        'service_id',
        'week_start',
        'submission_date',
        'status',
        'prepared_by',
        'prepared_name',
        'briefing',
        'notes',
        'progress_percent',
        'finance_progress_percent',
        'submitted_at',
      ),
  ]);
  const serviceNames = new Map((services as { id: string; name: string }[]).map((service) => [service.id, service.name]));
  const scopesByStaff = new Map<number, string[]>();
  for (const scope of scopes as { user_id: number; service_id: string }[]) {
    const ids = scopesByStaff.get(scope.user_id) ?? [];
    ids.push(scope.service_id);
    scopesByStaff.set(scope.user_id, ids);
  }
  const submissionMap = new Map(
    (submissions as DailyRow[]).map((submission) => [`${submission.prepared_by}:${submission.submission_date}:${submission.service_id}`, submission]),
  );
  const today = isoDate(new Date());

  return weeks.map((weekStart) => {
    const dates = workingWeekDates(weekStart);
    const expectedDates = dates.filter((date) => date <= today);
    const members = staff.map((member) => {
      const assignedIds = scopesByStaff.get(member.id) ?? [];
      const memberServices = assignedIds.map((id) => ({ id, name: serviceNames.get(id) ?? id }));
      const blockers: WeeklyChecklistSummary['staff'][number]['blockers'] = [];
      const clientsWaiting: WeeklyChecklistSummary['staff'][number]['clientsWaiting'] = [];
      const days = dates.map((date) => {
        const expected = expectedDates.includes(date);
        const items = memberServices.map((service) => {
          const submission = submissionMap.get(`${member.id}:${date}:${service.id}`);
          const briefing = parseJson<Record<string, string>>(submission?.briefing, {});
          const blocker = String(briefing.blockers ?? '').trim();
          const client = String(briefing.client ?? '').trim();
          if (meaningful(blocker)) blockers.push({ date, serviceName: service.name, text: blocker });
          if (meaningful(client)) clientsWaiting.push({ date, serviceName: service.name, text: client });
          const itemStatus: WeeklyChecklistSummary['staff'][number]['days'][number]['items'][number]['status'] = submission?.status ?? 'missing';
          return {
            id: submission?.id ?? null,
            serviceId: service.id,
            serviceName: service.name,
            status: itemStatus,
            progress: Number(submission?.progress_percent ?? 0),
            financeProgress: Number(submission?.finance_progress_percent ?? 0),
            briefing,
            notes: submission?.notes ?? '',
            submittedAt: submission?.submitted_at ?? null,
          };
        });
        const submitted = items.filter((item) => item.status === 'submitted').length;
        const hasDraft = items.some((item) => item.status === 'draft');
        const dayStatus: WeeklyChecklistSummary['staff'][number]['days'][number]['status'] = !memberServices.length
          ? 'unassigned'
          : !expected
            ? 'upcoming'
            : submitted === memberServices.length
              ? 'submitted'
              : hasDraft || submitted > 0
                ? 'draft'
                : 'missing';
        return { date, expected, status: dayStatus, submitted, total: memberServices.length, items };
      });
      const expectedDays = memberServices.length ? expectedDates.length : 0;
      const submittedDays = days.filter((day) => day.expected && day.total > 0 && day.submitted === day.total).length;
      const submittedItems = days.reduce((sum, day) => sum + day.items.filter((item) => item.status === 'submitted').length, 0);
      const expectedItems = expectedDays * memberServices.length;
      const completion = expectedItems ? Math.round((submittedItems / expectedItems) * 100) : 0;
      const memberStatus: WeeklyChecklistSummary['staff'][number]['status'] = !memberServices.length
        ? 'unassigned'
        : expectedDays === 5 && submittedDays === 5
          ? 'complete'
          : expectedDays < 5 && expectedDays > 0 && submittedDays === expectedDays
            ? 'in-progress'
            : submittedItems > 0
              ? 'partial'
              : 'missing';
      return {
        id: member.id,
        fullName: member.full_name,
        username: member.username,
        staffCategory: member.staff_category,
        services: memberServices,
        status: memberStatus,
        submittedDays,
        expectedDays,
        submittedItems,
        expectedItems,
        completion,
        blockers,
        clientsWaiting,
        days,
      };
    });
    return {
      weekStart,
      weekEnd: endOfWeek(weekStart),
      generatedAt: new Date().toISOString(),
      totals: {
        staff: members.length,
        complete: members.filter((member) => member.status === 'complete').length,
        partial: members.filter((member) => member.status === 'partial' || member.status === 'in-progress').length,
        missing: members.filter((member) => member.status === 'missing').length,
        unassigned: members.filter((member) => member.status === 'unassigned').length,
        submittedDays: members.reduce((sum, member) => sum + member.submittedDays, 0),
        expectedDays: members.reduce((sum, member) => sum + member.expectedDays, 0),
      },
      staff: members,
    };
  });
}

export async function notifyCompletedStaffWeek(userId: number, weekStart: string, trx: Knex.Transaction): Promise<void> {
  const member = await trx<StaffRow>('users').where({ id: userId, role: 'staff', status: 'active' }).forUpdate().first();
  if (!member) return;
  const serviceIds = await trx('user_services').where({ user_id: userId }).pluck('service_id');
  if (!serviceIds.length) return;
  const submitted = await trx('submissions')
    .where({ report_type: 'daily', prepared_by: userId, week_start: weekStart, status: 'submitted' })
    .select('submission_date', 'service_id');
  const keys = new Set((submitted as { submission_date: string; service_id: string }[]).map((row) => `${row.submission_date}:${row.service_id}`));
  const complete = workingWeekDates(weekStart).every((date) => (serviceIds as string[]).every((serviceId) => keys.has(`${date}:${serviceId}`)));
  if (!complete) return;
  await notifyManagers({
    type: 'checklist_week_complete',
    title: 'Weekly checklist received',
    message: `${member.full_name} completed every daily checklist for the week starting ${weekStart}.`,
    entityType: 'checklist',
    entityId: `${userId}:${weekStart}`,
    once: true,
  }, undefined, trx);
}
