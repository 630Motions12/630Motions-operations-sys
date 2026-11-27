import { db } from '../../db/knex';
import { forbidden, notFound } from '../../lib/errors';
import { isManager, type AuthUser } from '../../types/auth';

interface ProjectAccessRow {
  id: number;
  service_id: string | null;
  owner_user_id: number | null;
  created_by: number | null;
}

export async function findAccessibleProject(id: number, user: AuthUser): Promise<ProjectAccessRow> {
  const project = await db<ProjectAccessRow>('projects').where({ id }).first();
  if (!project) throw notFound('Project not found.');
  if (isManager(user)) return project;

  const owned = Number(project.owner_user_id) === user.id || Number(project.created_by) === user.id;
  const assigned = await db('tasks').where({ project_id: id, assignee_user_id: user.id }).first('id');
  const scoped = Boolean(project.service_id && user.serviceIds.includes(String(project.service_id)));
  if (!owned && !assigned && !scoped) throw forbidden('You do not have access to this project.');
  return project;
}
