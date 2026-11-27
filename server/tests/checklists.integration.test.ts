import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db } from '../src/db/knex';
import { isoDate, startOfWeek, workingWeekDates } from '../src/lib/week';
import { issueSession } from '../src/modules/auth/auth.service';

const describeIntegration = describe.skipIf(process.env.RUN_DB_INTEGRATION !== '1');

type TestUser = { id: number; username: string };
type Sessions = { admin: string; manager: string; secondManager: string; staffA: string; staffB: string; outsider: string };

const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const serviceId = `itd_${suffix}`;
const sectionId = `itd_section_${suffix}`;
const itemId = `itd_item_${suffix}`;
const financeSectionId = `itd_finance_${suffix}`;
const financeItemId = `itd_finance_item_${suffix}`;
const currentMonday = startOfWeek(isoDate(new Date()));
const weekStart = isoDate(new Date(Date.parse(`${currentMonday}T00:00:00Z`) - 7 * 86_400_000));
const dates = workingWeekDates(weekStart);
const dailyWeekStart = isoDate(new Date(Date.parse(`${weekStart}T00:00:00Z`) - 7 * 86_400_000));
const dailyDates = workingWeekDates(dailyWeekStart);
const userIds: number[] = [];
const submissionIds: number[] = [];
let users: TestUser[] = [];
let sessions: Sessions;

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function session(userId: number): Promise<string> {
  return (await issueSession(userId, {})).accessToken;
}

function dailyPayload(date: string, status: 'draft' | 'submitted', extra: Record<string, unknown> = {}) {
  return {
    serviceId,
    reportType: 'daily',
    date,
    weekStart: startOfWeek(date),
    status,
    responses: [
      { itemId, isDone: true, isNa: false, note: '' },
      { itemId: financeItemId, isDone: false, isNa: true, note: 'Not applicable today' },
    ],
    ...extra,
  };
}

describeIntegration('daily staff checklist workflows', () => {
  beforeAll(async () => {
    await db.migrate.latest();
    const passwordHash = await bcrypt.hash('IntegrationOnly123!', 10);
    await db('services').insert({ id: serviceId, name: 'Integration daily checklists' });
    await db('checklist_sections').insert([
      { id: sectionId, service_id: serviceId, number: 1, name: 'Daily work' },
      { id: financeSectionId, service_id: serviceId, number: 2, name: 'Finance controls', is_finance: true },
    ]);
    await db('checklist_items').insert([
      { id: itemId, section_id: sectionId, text: 'Complete the daily work item' },
      { id: financeItemId, section_id: financeSectionId, text: 'Close the daily finance item' },
    ]);

    const definitions = [
      ['admin', 'admin', null],
      ['manager', 'manager', null],
      ['second_manager', 'manager', null],
      ['staff_a', 'staff', 'partnership'],
      ['staff_b', 'staff', 'business_development'],
      ['outsider', 'staff', null],
    ] as const;
    const inserted: TestUser[] = [];
    for (const [label, role, staffCategory] of definitions) {
      const username = `itd_${label}_${suffix}`;
      const [id] = await db('users').insert({
        username,
        full_name: `Integration ${label}`,
        password_hash: passwordHash,
        role,
        status: 'active',
        staff_category: staffCategory,
        must_change_password: false,
      });
      inserted.push({ id: Number(id), username });
    }
    users = inserted;
    userIds.push(...inserted.map((user) => user.id));
    await db('user_services').insert([
      { user_id: inserted[3]!.id, service_id: serviceId },
      { user_id: inserted[4]!.id, service_id: serviceId },
    ]);
    sessions = {
      admin: await session(inserted[0]!.id),
      manager: await session(inserted[1]!.id),
      secondManager: await session(inserted[2]!.id),
      staffA: await session(inserted[3]!.id),
      staffB: await session(inserted[4]!.id),
      outsider: await session(inserted[5]!.id),
    };
  }, 120_000);

  afterAll(async () => {
    const checklistEntities = userIds.slice(3, 5).map((id) => `${id}:${weekStart}`);
    await db('notifications').where({ type: 'checklist_week_complete' }).whereIn('entity_id', checklistEntities).del();
    if (submissionIds.length) {
      await db('audit_events').where({ entity_type: 'submission' }).whereIn('entity_id', submissionIds.map(String)).del();
    }
    if (userIds.length) await db('audit_events').whereIn('actor_user_id', userIds).del();
    await db('submissions').where({ service_id: serviceId }).del();
    if (userIds.length) await db('users').whereIn('id', userIds).del();
    await db('services').where({ id: serviceId }).del();
    await db.destroy();
  });

  it('isolates daily records and enforces N/A, date and locking rules', async () => {
    const date = dailyDates[0]!;
    const missingFinance = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffA))
      .send({ ...dailyPayload(date, 'submitted'), responses: [{ itemId, isDone: true }] });
    expect(missingFinance.status).toBe(409);

    const invalidState = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffA))
      .send({
        ...dailyPayload(date, 'draft'),
        responses: [{ itemId, isDone: true, isNa: true }],
      });
    expect(invalidState.status).toBe(422);

    const created = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffA))
      .send(dailyPayload(date, 'submitted'));
    expect(created.status).toBe(201);
    const submissionId = Number(created.body.data.id);
    submissionIds.push(submissionId);
    expect(created.body.data).toMatchObject({ reportType: 'daily', date, progress: 100, financeProgress: 100 });
    const financeResponse = await db('submission_responses').where({ submission_id: submissionId, item_id: financeItemId }).first();
    expect(Number(financeResponse?.is_na)).toBe(1);

    const secondStaff = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffB))
      .send(dailyPayload(date, 'draft'));
    expect(secondStaff.status).toBe(201);
    const secondStaffId = Number(secondStaff.body.data.id);
    submissionIds.push(secondStaffId);
    expect(secondStaffId).not.toBe(submissionId);

    const nextDay = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffA))
      .send(dailyPayload(dailyDates[1]!, 'draft'));
    expect(nextDay.status).toBe(201);
    const nextDayId = Number(nextDay.body.data.id);
    submissionIds.push(nextDayId);
    expect(nextDayId).not.toBe(submissionId);

    const updatedDraft = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffB))
      .send({ ...dailyPayload(date, 'draft'), notes: 'Updated draft' });
    expect([200, 201]).toContain(updatedDraft.status);
    expect(Number(updatedDraft.body.data.id)).toBe(secondStaffId);

    const tomorrow = isoDate(new Date(Date.now() + 86_400_000));
    const future = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffA))
      .send(dailyPayload(tomorrow, 'draft'));
    expect(future.status).toBe(400);

    const legacyWeekly = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffA))
      .send({ serviceId, reportType: 'weekly', weekStart, status: 'draft', responses: [] });
    expect(legacyWeekly.status).toBe(403);

    const ownList = await request(app)
      .get('/api/checklists')
      .query({ reportType: 'daily', date })
      .set(bearer(sessions.staffA));
    expect(ownList.status).toBe(200);
    expect(ownList.body.data.map((row: { id: number }) => Number(row.id))).toEqual([submissionId]);

    const managerList = await request(app)
      .get('/api/checklists')
      .query({ reportType: 'daily', weekStart: dailyWeekStart })
      .set(bearer(sessions.manager));
    expect(managerList.status).toBe(200);
    expect(managerList.body.data.map((row: { id: number }) => Number(row.id))).toEqual(
      expect.arrayContaining([submissionId, secondStaffId, nextDayId]),
    );

    const locked = await request(app)
      .patch(`/api/checklists/${submissionId}`)
      .set(bearer(sessions.staffA))
      .send({ notes: 'Staff cannot change a submitted report' });
    expect(locked.status).toBe(409);

    const outsiderList = await request(app)
      .get('/api/checklists')
      .query({ reportType: 'daily', date })
      .set(bearer(sessions.outsider));
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.data).toEqual([]);

    const outsiderCreate = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.outsider))
      .send(dailyPayload(date, 'draft'));
    expect(outsiderCreate.status).toBe(403);
  }, 120_000);

  it('builds per-staff weekly summaries and sends one completion notification', async () => {
    const staffA = users[3]!;
    const staffB = users[4]!;
    const manager = users[1]!;
    const secondManager = users[2]!;
    let finalSubmissionId = 0;

    for (const [index, date] of dates.entries()) {
      const response = await request(app)
        .post('/api/checklists')
        .set(bearer(sessions.staffA))
        .send(dailyPayload(date, 'submitted', {
          briefing: {
            yesterday: 'Completed the planned work',
            today: 'Continue the assigned work by close of day',
            blockers: index === 0 ? 'Waiting for client approval' : 'none',
            client: index === 0 ? 'Client is waiting for a response' : 'no',
            comments: 'Daily handover note',
          },
          notes: `Day ${index + 1} handover`,
        }));
      expect([200, 201]).toContain(response.status);
      const id = Number(response.body.data.id);
      if (!submissionIds.includes(id)) submissionIds.push(id);
      finalSubmissionId = id;
      if (index < dates.length - 1) {
        const earlyNotifications = await db('notifications')
          .where({ type: 'checklist_week_complete', entity_id: `${staffA.id}:${weekStart}` })
          .count({ count: '*' });
        expect(Number(earlyNotifications[0]?.count)).toBe(0);
      }
    }

    const staffBSubmission = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staffB))
      .send(dailyPayload(dates[0]!, 'submitted'));
    expect([200, 201]).toContain(staffBSubmission.status);
    const staffBSubmissionId = Number(staffBSubmission.body.data.id);
    if (!submissionIds.includes(staffBSubmissionId)) submissionIds.push(staffBSubmissionId);

    const completionNotifications = () => db('notifications')
      .where({ type: 'checklist_week_complete', entity_id: `${staffA.id}:${weekStart}` })
      .whereIn('user_id', [manager.id, secondManager.id])
      .select('user_id');

    expect(await completionNotifications()).toHaveLength(2);

    const managerReview = await request(app)
      .patch(`/api/checklists/${finalSubmissionId}`)
      .set(bearer(sessions.manager))
      .send({ ...dailyPayload(dates[4]!, 'submitted'), notes: 'Manager reviewed the completed week' });
    expect(managerReview.status).toBe(200);
    expect(await completionNotifications()).toHaveLength(2);

    const summary = await request(app)
      .get('/api/checklists/weekly-summary')
      .query({ week: weekStart })
      .set(bearer(sessions.manager));
    expect(summary.status).toBe(200);
    const memberA = summary.body.data.staff.find((member: { id: number }) => Number(member.id) === staffA.id);
    const memberB = summary.body.data.staff.find((member: { id: number }) => Number(member.id) === staffB.id);
    expect(memberA).toMatchObject({ status: 'complete', submittedDays: 5, expectedDays: 5, completion: 100 });
    expect(memberA.blockers).toHaveLength(1);
    expect(memberA.clientsWaiting).toHaveLength(1);
    expect(memberB).toMatchObject({ status: 'partial', submittedDays: 1, expectedDays: 5 });

    const dashboard = await request(app).get('/api/dashboard').set(bearer(sessions.manager));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.checklist.staff).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: staffA.id, serviceIds: [serviceId], status: 'missing' }),
        expect.objectContaining({ id: staffB.id, serviceIds: [serviceId], status: 'missing' }),
      ]),
    );

    const exportResponse = await request(app)
      .get('/api/reports/export')
      .query({ type: 'weekly-checklists', from: weekStart, to: dates[4] })
      .set(bearer(sessions.manager));
    expect(exportResponse.status).toBe(200);
    expect(exportResponse.text).toContain('Week starting');
    expect(exportResponse.text).toContain('Integration staff_a');
    expect(exportResponse.text).toContain('Integration staff_b');
  }, 120_000);
});
