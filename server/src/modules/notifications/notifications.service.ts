import type { Knex } from 'knex';
import { db } from '../../db/knex';

export interface NotificationInput {
  userId: number;
  type:
    | 'task_assigned'
    | 'task_updated'
    | 'task_comment'
    | 'feedback_received'
    | 'feedback_updated'
    | 'project_update'
    | 'checklist_week_complete';
  title: string;
  message: string;
  entityType: 'task' | 'feedback' | 'project' | 'checklist';
  entityId: number | string;
  once?: boolean;
}

const store = (trx?: Knex.Transaction): Knex | Knex.Transaction => trx ?? db;

export async function createNotification(input: NotificationInput, trx?: Knex.Transaction): Promise<void> {
  await store(trx)('notifications').insert({
    user_id: input.userId,
    type: input.type,
    title: input.title,
    message: input.message.slice(0, 500),
    entity_type: input.entityType,
    entity_id: String(input.entityId),
  });
}

export async function notifyManagers(
  input: Omit<NotificationInput, 'userId'>,
  excludedUserId?: number,
  trx?: Knex.Transaction,
): Promise<void> {
  const query = store(trx)('users').select('id').where({ status: 'active' }).whereIn('role', ['admin', 'manager']);
  if (excludedUserId) query.whereNot({ id: excludedUserId });
  const managers = await query;
  if (!managers.length) return;
  let recipients = managers as { id: number }[];
  if (input.once) {
    const existing = await store(trx)('notifications')
      .where({ type: input.type, entity_type: input.entityType, entity_id: String(input.entityId) })
      .whereIn('user_id', recipients.map((manager) => manager.id))
      .pluck('user_id');
    const notified = new Set((existing as number[]).map(Number));
    recipients = recipients.filter((manager) => !notified.has(manager.id));
  }
  if (!recipients.length) return;
  await store(trx)('notifications').insert(
    recipients.map((manager) => ({
      user_id: manager.id,
      type: input.type,
      title: input.title,
      message: input.message.slice(0, 500),
      entity_type: input.entityType,
      entity_id: String(input.entityId),
    })),
  );
}
