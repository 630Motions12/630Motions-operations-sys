import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db } from '../src/db/knex';
import { issueSession } from '../src/modules/auth/auth.service';
import { hashPublicToken, isValidPublicToken } from '../src/modules/collaboration/public-token';
import { currentWeekStart, isoDate } from '../src/lib/week';

const describeIntegration = describe.skipIf(process.env.RUN_DB_INTEGRATION !== '1');

type TestUser = { id: number; username: string };
type Sessions = { admin: string; manager: string; secondManager: string; staff: string; outsider: string };

const serviceId = `it_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
const userIds: number[] = [];
const taskIds: number[] = [];
const projectIds: number[] = [];
const submissionIds: number[] = [];
const feedbackIds: number[] = [];
let users: TestUser[] = [];
let sessions: Sessions;
let passwordHash: string;

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function session(userId: number): Promise<string> {
  return (await issueSession(userId, {})).accessToken;
}

describeIntegration('unified collaboration workflows', () => {
  beforeAll(async () => {
    await db.migrate.latest();
    passwordHash = await bcrypt.hash('IntegrationOnly123!', 10);
    const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
    const definitions = [
      ['admin', 'admin'],
      ['manager', 'manager'],
      ['second_manager', 'manager'],
      ['staff', 'staff'],
      ['outsider', 'staff'],
    ] as const;
    const inserted: TestUser[] = [];
    for (const [label, role] of definitions) {
      const username = `it_${label}_${suffix}`;
      const [id] = await db('users').insert({
        username,
        full_name: `Integration ${label}`,
        password_hash: passwordHash,
        role,
        status: 'active',
        must_change_password: false,
      });
      inserted.push({ id: Number(id), username });
    }
    users = inserted;
    userIds.push(...inserted.map((user) => user.id));
    await db('services').insert({ id: serviceId, name: 'Integration service line' });
    const sectionId = `it_section_${suffix}`;
    const itemId = `it_item_${suffix}`;
    await db('checklist_sections').insert({ id: sectionId, service_id: serviceId, number: 1, name: 'Integration section' });
    await db('checklist_items').insert({ id: itemId, section_id: sectionId, text: 'Integration checklist item' });
    await db('user_services').insert({ user_id: inserted[3]!.id, service_id: serviceId });
    sessions = {
      admin: await session(inserted[0]!.id),
      manager: await session(inserted[1]!.id),
      secondManager: await session(inserted[2]!.id),
      staff: await session(inserted[3]!.id),
      outsider: await session(inserted[4]!.id),
    };
  }, 120_000);

  afterAll(async () => {
    const trackedEntities = { task: taskIds, submission: submissionIds, project: projectIds, feedback: feedbackIds, user: userIds };
    for (const [entityType, ids] of Object.entries(trackedEntities)) {
      if (!ids.length) continue;
      const entityIds = ids.map(String);
      await db('notifications').where({ entity_type: entityType }).whereIn('entity_id', entityIds).del();
      await db('audit_events').where({ entity_type: entityType }).whereIn('entity_id', entityIds).del();
    }
    if (userIds.length) {
      await db('notifications').whereIn('user_id', userIds).del();
      await db('audit_events').whereIn('actor_user_id', userIds).del();
    }
    if (taskIds.length) await db('tasks').whereIn('id', taskIds).del();
    if (submissionIds.length) await db('submissions').whereIn('id', submissionIds).del();
    if (projectIds.length) await db('projects').whereIn('id', projectIds).del();
    if (userIds.length) await db('users').whereIn('id', userIds).del();
    await db('services').where({ id: serviceId }).del();
    await db.destroy();
  });

  it('persists staff categories, deduplicates scopes and serves daily checklists', async () => {
    const username = `it_cat_${randomUUID().replaceAll('-', '').slice(0, 18)}`;
    const created = await request(app)
      .post('/api/users')
      .set(bearer(sessions.admin))
      .send({
        username,
        fullName: 'Integration category staff',
        role: 'staff',
        staffCategory: 'partnership',
        serviceIds: [serviceId, serviceId],
        password: 'IntegrationOnly123!',
      });
    expect(created.status).toBe(201);
    expect(created.body.data.user).toMatchObject({ role: 'staff', staffCategory: 'partnership', serviceIds: [serviceId] });
    const userId = Number(created.body.data.user.id);
    userIds.push(userId);

    const filtered = await request(app)
      .get('/api/users')
      .query({ q: username, staffCategory: 'partnership' })
      .set(bearer(sessions.admin));
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toEqual([expect.objectContaining({ id: userId, staffCategory: 'partnership' })]);

    const recategorized = await request(app)
      .patch(`/api/users/${userId}`)
      .set(bearer(sessions.admin))
      .send({ staffCategory: 'business_development' });
    expect(recategorized.status).toBe(200);
    expect(recategorized.body.data.staffCategory).toBe('business_development');

    const promoted = await request(app)
      .patch(`/api/users/${userId}`)
      .set(bearer(sessions.admin))
      .send({ role: 'manager', staffCategory: 'partnership' });
    expect(promoted.status).toBe(200);
    expect(promoted.body.data.staffCategory).toBeNull();

    const invalidCategory = await request(app)
      .patch(`/api/users/${userId}`)
      .set(bearer(sessions.admin))
      .send({ staffCategory: 'sales' });
    expect(invalidCategory.status).toBe(422);

    const checklist = await request(app)
      .post('/api/checklists')
      .set(bearer(sessions.staff))
      .send({ serviceId, reportType: 'daily', date: isoDate(new Date()), weekStart: currentWeekStart(), status: 'draft', responses: [] });
    expect(checklist.status).toBe(201);
    const submissionId = Number(checklist.body.data.id);
    submissionIds.push(submissionId);
    expect(checklist.body.data.weekStart).toBe(currentWeekStart());

    const dashboard = await request(app).get('/api/dashboard').set(bearer(sessions.staff));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.payroll).toBeNull();
    expect(dashboard.body.data.checklist.services).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: serviceId, status: 'draft' })]),
    );
  }, 120_000);

  it('isolates public sharing, feedback and team collaboration', async () => {
    const [admin, manager, secondManager, staff, outsider] = users;
    expect(admin && manager && secondManager && staff && outsider).toBeTruthy();

    const invalid = await request(app).get('/api/public/projects/not-a-valid-link');
    expect(invalid.status).toBe(404);

    const projectResponse = await request(app)
      .post('/api/projects')
      .set(bearer(sessions.manager))
      .send({
        name: `Integration project ${randomUUID()}`,
        serviceId,
        ownerUserId: manager!.id,
        description: 'Temporary integration verification project.',
        status: 'In Progress',
      });
    expect(projectResponse.status).toBe(201);
    const projectId = Number(projectResponse.body.data.id);
    projectIds.push(projectId);
    expect(projectResponse.body.data.publicTokenHash).toBeUndefined();
    expect(projectResponse.body.data.publicLinkEnabled).toBe(false);

    const staffLinkAttempt = await request(app)
      .post(`/api/projects/${projectId}/client-link`)
      .set(bearer(sessions.staff));
    expect(staffLinkAttempt.status).toBe(403);

    const linkResponse = await request(app)
      .post(`/api/projects/${projectId}/client-link`)
      .set(bearer(sessions.manager));
    expect(linkResponse.status).toBe(201);
    const token = String(linkResponse.body.data.token);
    expect(isValidPublicToken(token)).toBe(true);
    expect(linkResponse.body.data.path).toBe(`/feedback/${token}`);
    const stored = await db('projects').where({ id: projectId }).first('public_token_hash');
    expect(stored?.public_token_hash).toBe(hashPublicToken(token));
    expect(stored?.public_token_hash).not.toBe(token);

    const publicProject = await request(app).get(`/api/public/projects/${token}`);
    expect(publicProject.status).toBe(200);
    expect(publicProject.body.data.project).toMatchObject({ id: projectId, status: 'In Progress' });
    expect(publicProject.body.data.project.budget).toBeUndefined();
    expect(publicProject.body.data.project.ownerUserId).toBeUndefined();

    const outsiderUpdate = await request(app)
      .post(`/api/projects/${projectId}/updates`)
      .set(bearer(sessions.outsider))
      .send({ title: 'Restricted update', message: 'This must not be published.' });
    expect(outsiderUpdate.status).toBe(403);

    const updateResponse = await request(app)
      .post(`/api/projects/${projectId}/updates`)
      .set(bearer(sessions.staff))
      .send({ title: 'Development milestone', message: 'The current development milestone is ready for review.' });
    expect(updateResponse.status).toBe(201);
    const publicUpdates = await request(app).get(`/api/public/projects/${token}/updates`);
    expect(publicUpdates.status).toBe(200);
    expect(publicUpdates.body.data.updates).toEqual([
      expect.objectContaining({ title: 'Development milestone', authorName: 'Integration staff' }),
    ]);

    const managerNotifications = await request(app).get('/api/notifications').set(bearer(sessions.manager));
    expect(managerNotifications.status).toBe(200);
    expect(managerNotifications.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'project_update', entityId: String(projectId) })]),
    );

    const badRating = await request(app)
      .post(`/api/public/projects/${token}/feedback`)
      .send({ submitterName: 'Client reviewer', category: 'Quality', rating: 6, message: 'This rating is invalid.' });
    expect(badRating.status).toBe(422);

    const feedbackResponse = await request(app)
      .post(`/api/public/projects/${token}/feedback`)
      .send({
        submitterName: 'Client reviewer',
        submitterEmail: 'client@example.test',
        category: 'Quality',
        rating: 4,
        message: 'The latest delivery is clear and easy to review.',
      });
    expect(feedbackResponse.status).toBe(201);
    const feedbackId = Number(feedbackResponse.body.data.id);
    feedbackIds.push(feedbackId);

    const staffInbox = await request(app).get('/api/feedback').set(bearer(sessions.staff));
    expect(staffInbox.status).toBe(403);
    const managerInbox = await request(app).get('/api/feedback').set(bearer(sessions.manager));
    expect(managerInbox.status).toBe(200);
    expect(managerInbox.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: feedbackId, submitterName: 'Client reviewer', rating: 4 })]),
    );

    const invalidAssignee = await request(app)
      .patch(`/api/feedback/${feedbackId}`)
      .set(bearer(sessions.manager))
      .send({ assignedToUserId: staff!.id });
    expect(invalidAssignee.status).toBe(409);

    const triageResponse = await request(app)
      .patch(`/api/feedback/${feedbackId}`)
      .set(bearer(sessions.manager))
      .send({ assignedToUserId: secondManager!.id });
    expect(triageResponse.status).toBe(200);
    expect(triageResponse.body.data).toMatchObject({ status: 'in_review', assignedToUserId: secondManager!.id });

    const replyResponse = await request(app)
      .post(`/api/feedback/${feedbackId}/replies`)
      .set(bearer(sessions.secondManager))
      .send({ message: 'Reviewed internally; follow up with the delivery team.' });
    expect(replyResponse.status).toBe(201);
    const feedbackDetail = await request(app).get(`/api/feedback/${feedbackId}`).set(bearer(sessions.manager));
    expect(feedbackDetail.body.data.replies).toEqual([
      expect.objectContaining({ message: 'Reviewed internally; follow up with the delivery team.', authorId: secondManager!.id }),
    ]);

    const resolved = await request(app)
      .patch(`/api/feedback/${feedbackId}`)
      .set(bearer(sessions.manager))
      .send({ status: 'resolved', assignedToUserId: null });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data).toMatchObject({ status: 'resolved', assignedToUserId: null, resolvedBy: manager!.id });

    const taskResponse = await request(app)
      .post('/api/tasks')
      .set(bearer(sessions.manager))
      .send({ title: `Integration task ${randomUUID()}`, projectId, serviceId, assigneeUserId: staff!.id });
    expect(taskResponse.status).toBe(201);
    const taskId = Number(taskResponse.body.data.id);
    taskIds.push(taskId);
    const assignedNotifications = await request(app).get('/api/notifications').set(bearer(sessions.staff));
    expect(assignedNotifications.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'task_assigned', entityId: String(taskId) })]),
    );

    const statusUpdate = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set(bearer(sessions.staff))
      .send({ status: 'In Progress' });
    expect(statusUpdate.status).toBe(200);
    expect(statusUpdate.body.data.status).toBe('In Progress');

    const outsiderComments = await request(app).get(`/api/tasks/${taskId}/comments`).set(bearer(sessions.outsider));
    expect(outsiderComments.status).toBe(403);
    const staffComment = await request(app)
      .post(`/api/tasks/${taskId}/comments`)
      .set(bearer(sessions.staff))
      .send({ message: 'Implementation is underway and on schedule.' });
    expect(staffComment.status).toBe(201);
    const managerComment = await request(app)
      .post(`/api/tasks/${taskId}/comments`)
      .set(bearer(sessions.manager))
      .send({ message: 'Please flag any blockers in this thread.' });
    expect(managerComment.status).toBe(201);
    const comments = await request(app).get(`/api/tasks/${taskId}/comments`).set(bearer(sessions.staff));
    expect(comments.body.data).toHaveLength(2);

    const taskNotifications = await request(app).get('/api/notifications').set(bearer(sessions.manager));
    expect(taskNotifications.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'task_updated', entityId: String(taskId) }),
        expect.objectContaining({ type: 'task_comment', entityId: String(taskId) }),
        expect.objectContaining({ type: 'feedback_received', entityId: String(feedbackId) }),
      ]),
    );

    const rotated = await request(app)
      .post(`/api/projects/${projectId}/client-link`)
      .set(bearer(sessions.manager));
    expect(rotated.status).toBe(201);
    const nextToken = String(rotated.body.data.token);
    expect(nextToken).not.toBe(token);
    expect((await request(app).get(`/api/public/projects/${token}`)).status).toBe(404);
    expect((await request(app).get(`/api/public/projects/${nextToken}`)).status).toBe(200);

    const linkStatus = await request(app).get(`/api/projects/${projectId}/client-link`).set(bearer(sessions.manager));
    expect(linkStatus.body.data).toMatchObject({ enabled: true });
    expect(linkStatus.body.data.token).toBeUndefined();

    const revoked = await request(app).delete(`/api/projects/${projectId}/client-link`).set(bearer(sessions.manager));
    expect(revoked.status).toBe(204);
    expect((await request(app).get(`/api/public/projects/${nextToken}`)).status).toBe(404);
    expect((await request(app).post(`/api/public/projects/${nextToken}/feedback`).send({
      submitterName: 'Client reviewer',
      message: 'A revoked link must not accept feedback.',
    })).status).toBe(404);
  }, 120_000);
});
