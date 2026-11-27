import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, ScrollText } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { PageMeta, Row } from '../lib/types';
import { DataTable } from '../components/DataTable';
import { Badge, Button, Card, ErrorState, Field, Loader, Modal, PageHeader, Pagination } from '../components/ui';

interface AuditEvent extends Row {
  id: number;
  occurredAt: string;
  actorUserId: number | null;
  actorUsername: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  detail: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
}

const ENTITY_TYPES = [
  'user',
  'settings',
  'client',
  'project',
  'task',
  'finance_transaction',
  'invoice',
  'quotation',
  'receipt',
  'payroll_run',
  'payroll_record',
  'employee',
  'hire',
  'inventory_asset',
  'submission',
  'leave_request',
  'tax_setting',
];

const actionTone = (action: string): 'green' | 'red' | 'amber' | 'blue' | 'slate' => {
  if (/deleted|rejected|cancelled|voided|reverse/.test(action)) return 'red';
  if (/approved|paid|created/.test(action)) return 'green';
  if (/submitted|pending/.test(action)) return 'amber';
  if (/updated|reset|changed/.test(action)) return 'blue';
  return 'slate';
};

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actor, setActor] = useState('');
  const [requestId, setRequestId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(qInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [qInput]);

  const actionsQuery = useQuery({
    queryKey: ['audit-actions'],
    queryFn: async () => (await api.get<string[]>('/audit/actions')).data ?? [],
  });

  const query = useQuery({
    queryKey: ['audit', { page, q, action, entityType, actor, requestId, from, to }],
    queryFn: async () => {
      const response = await api.get<AuditEvent[]>('/audit', {
        page,
        pageSize: 25,
        q: q || undefined,
        action: action || undefined,
        entityType: entityType || undefined,
        actor: actor || undefined,
        requestId: requestId || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      return { data: response.data ?? [], meta: response.meta! } satisfies { data: AuditEvent[]; meta: PageMeta };
    },
  });

  const resetFilters = () => {
    setQInput('');
    setQ('');
    setAction('');
    setEntityType('');
    setActor('');
    setRequestId('');
    setFrom('');
    setTo('');
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Audit trail"
        subtitle="Every sensitive action is recorded with actor, entity, request and network context. Immutable and chronological."
        actions={
          <Button variant="ghost" icon={<RefreshCw size={15} />} onClick={() => void query.refetch()}>
            Refresh
          </Button>
        }
      />

      <Card>
        <div className="filter-bar" style={{ borderRadius: 10, marginBottom: 16 }}>
          <Field label="Search">
            <input
              className="input"
              placeholder="Action, actor, entity, detail…"
              value={qInput}
              onChange={(event) => setQInput(event.target.value)}
            />
          </Field>
          <Field label="Action">
            <select className="select" value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }}>
              <option value="">All actions</option>
              {(actionsQuery.data ?? []).map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Entity">
            <select className="select" value={entityType} onChange={(event) => { setEntityType(event.target.value); setPage(1); }}>
              <option value="">All entities</option>
              {ENTITY_TYPES.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Actor">
            <input className="input" placeholder="username" value={actor} onChange={(event) => { setActor(event.target.value); setPage(1); }} />
          </Field>
          <Field label="Request ID">
            <input className="input" value={requestId} onChange={(event) => { setRequestId(event.target.value); setPage(1); }} />
          </Field>
          <Field label="From">
            <input className="input" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} />
          </Field>
          <Field label="To">
            <input className="input" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} />
          </Field>
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            Clear
          </Button>
        </div>

        {query.isLoading ? (
          <Loader label="Reading audit trail…" />
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <DataTable<AuditEvent>
              columns={[
                { key: 'occurredAt', header: 'When', render: (row) => <span className="small">{formatDateTime(row.occurredAt)}</span> },
                { key: 'action', header: 'Action', render: (row) => <Badge tone={actionTone(row.action)}>{row.action}</Badge> },
                {
                  key: 'entityType',
                  header: 'Entity',
                  render: (row) => (
                    <span>
                      <strong>{row.entityType ?? '—'}</strong>
                      {row.entityId ? <span className="muted small"> #{row.entityId}</span> : null}
                    </span>
                  ),
                },
                { key: 'actorUsername', header: 'Actor', render: (row) => row.actorUsername },
                { key: 'ipAddress', header: 'IP', render: (row) => row.ipAddress ?? '—' },
                {
                  key: 'requestId',
                  header: 'Request',
                  render: (row) => (row.requestId ? <code className="small">{row.requestId.slice(0, 8)}</code> : '—'),
                },
              ]}
              rows={query.data?.data ?? []}
              onRowClick={(row) => setSelected(row)}
              emptyTitle="No audit events"
              emptyDescription="Adjust the filters to widen the search."
              actions={(row) => (
                <button type="button" className="icon-btn" title="View detail" aria-label="View detail" onClick={() => setSelected(row)}>
                  <ScrollText size={15} />
                </button>
              )}
            />
            <Pagination
              meta={query.data?.meta}
              onPage={(next) => {
                setPage(next);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        title="Audit event"
        subtitle={selected ? `${selected.action} · ${formatDateTime(selected.occurredAt)}` : undefined}
        onClose={() => setSelected(null)}
        wide
        footer={
          <Button variant="ghost" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected ? (
          <>
            <dl className="kv">
              <dt>Event ID</dt>
              <dd>#{selected.id}</dd>
              <dt>Action</dt>
              <dd>
                <Badge tone={actionTone(selected.action)}>{selected.action}</Badge>
              </dd>
              <dt>Entity</dt>
              <dd>
                {selected.entityType ?? '—'}
                {selected.entityId ? ` #${selected.entityId}` : ''}
              </dd>
              <dt>Actor</dt>
              <dd>
                {selected.actorUsername}
                {selected.actorUserId ? <span className="muted small"> · user #{selected.actorUserId}</span> : null}
              </dd>
              <dt>Request ID</dt>
              <dd>
                <code>{selected.requestId ?? '—'}</code>
              </dd>
              <dt>IP address</dt>
              <dd>{selected.ipAddress ?? '—'}</dd>
              <dt>User agent</dt>
              <dd className="small">{selected.userAgent ?? '—'}</dd>
            </dl>
            <div className="section-title" style={{ marginTop: 18 }}>
              <h2>Detail</h2>
            </div>
            <pre
              style={{
                margin: 0,
                padding: 14,
                borderRadius: 10,
                background: 'var(--surface-2)',
                border: '1px solid var(--line)',
                fontSize: 12,
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {selected.detail ? JSON.stringify(selected.detail, null, 2) : 'No structured detail recorded.'}
            </pre>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
