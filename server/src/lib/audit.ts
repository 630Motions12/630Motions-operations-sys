import type { Knex } from 'knex';
import type { Request } from 'express';
import { db } from '../db/knex';
import type { AuthUser } from '../types/auth';
import { logger } from './logger';

export interface AuditEntry {
  action: string;
  entityType?: string;
  entityId?: string | number | null;
  detail?: Record<string, unknown> | null;
  actor?: AuthUser | null;
  request?: Request | null;
}

export async function recordAudit(entry: AuditEntry, trx?: Knex.Transaction): Promise<void> {
  const executor = trx ?? db;
  await executor('audit_events').insert({
    occurred_at: new Date(),
    actor_user_id: entry.actor?.id ?? null,
    actor_username: entry.actor?.username ?? 'system',
    action: entry.action,
    entity_type: entry.entityType ?? null,
    entity_id: entry.entityId != null ? String(entry.entityId) : null,
    detail: entry.detail ? JSON.stringify(entry.detail) : null,
    ip_address: entry.request?.ip ?? null,
    user_agent: entry.request?.headers['user-agent']?.slice(0, 255) ?? null,
    request_id: entry.request?.requestId ?? null,
  });
}

export function safeAudit(entry: AuditEntry): void {
  recordAudit(entry).catch((error) => {
    logger.error({ err: error, action: entry.action }, 'Failed to write audit event');
  });
}
