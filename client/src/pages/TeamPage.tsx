import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Pencil, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { PageMeta, Role, Row, StaffCategory } from '../lib/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { useLookups } from '../components/LookupContext';
import { DataTable } from '../components/DataTable';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Loader,
  Modal,
  PageHeader,
  Pagination,
  StatusBadge,
} from '../components/ui';

interface TeamUser extends Row {
  id: number;
  username: string;
  email: string | null;
  fullName: string;
  photoData: string | null;
  role: Role;
  staffCategory: StaffCategory | null;
  status: 'active' | 'inactive';
  mustChangePassword: boolean;
  serviceIds: string[];
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface TeamResponse {
  data: TeamUser[];
  meta: PageMeta;
}

interface UserForm {
  username: string;
  fullName: string;
  email: string;
  role: Role;
  staffCategory: StaffCategory | null;
  status: 'active' | 'inactive';
  serviceIds: string[];
  password: string;
}

const emptyForm: UserForm = {
  username: '',
  fullName: '',
  email: '',
  role: 'staff',
  staffCategory: null,
  status: 'active',
  serviceIds: [],
  password: '',
};

const ROLE_TONE: Record<Role, 'gold' | 'blue' | 'slate'> = {
  admin: 'gold',
  manager: 'blue',
  staff: 'slate',
};

const STAFF_CATEGORY_LABELS: Record<StaffCategory, string> = {
  partnership: 'Partnership',
  business_development: 'Business Development',
};

const STAFF_CATEGORY_TONES: Record<StaffCategory, 'purple' | 'blue'> = {
  partnership: 'purple',
  business_development: 'blue',
};

export default function TeamPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const lookups = useLookups();
  const { user: currentUser } = useAuth();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [staffCategoryFilter, setStaffCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: ['team', { page, search, roleFilter, staffCategoryFilter, statusFilter }],
    queryFn: async () => {
      const response = await api.get<TeamUser[]>('/users', {
        page,
        pageSize: 20,
        q: search || undefined,
        role: roleFilter || undefined,
        staffCategory: staffCategoryFilter || undefined,
        status: statusFilter || undefined,
      });
      return { data: response.data ?? [], meta: response.meta! } satisfies TeamResponse;
    },
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TeamUser | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [formError, setFormError] = useState('');
  const [revealed, setRevealed] = useState<{ username: string; password: string } | null>(null);
  const [resetting, setResetting] = useState<TeamUser | null>(null);

  const saveUser = useMutation({
    mutationFn: async () => {
      if (editing) {
        await api.patch(`/users/${editing.id}`, {
          fullName: form.fullName,
          email: form.email || null,
          role: form.role,
          staffCategory: form.role === 'staff' ? form.staffCategory : null,
          status: form.status,
          serviceIds: form.serviceIds,
        });
        return null;
      }
      const response = await api.post<{ user: TeamUser; temporaryPassword?: string }>('/users', {
        username: form.username,
        fullName: form.fullName,
        email: form.email || undefined,
        role: form.role,
        staffCategory: form.role === 'staff' ? form.staffCategory : undefined,
        status: form.status,
        serviceIds: form.serviceIds,
        password: form.password || undefined,
      });
      return response.data;
    },
    onSuccess: async (created) => {
      toast.success(editing ? 'Team member updated.' : 'Team member created.');
      setOpen(false);
      setEditing(null);
      setForm(emptyForm);
      if (created?.temporaryPassword) {
        setRevealed({ username: created.user.username, password: created.temporaryPassword });
      }
      await queryClient.invalidateQueries({ queryKey: ['team'] });
      lookups.refresh();
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const resetPassword = useMutation({
    mutationFn: async (member: TeamUser) => {
      const response = await api.post<{ temporaryPassword: string }>(`/users/${member.id}/reset-password`);
      return { username: member.username, password: response.data.temporaryPassword };
    },
    onSuccess: async (result) => {
      setResetting(null);
      setRevealed(result);
      toast.success('Password reset. Share the temporary password securely.');
      await queryClient.invalidateQueries({ queryKey: ['team'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setOpen(true);
  };

  const openEdit = (member: TeamUser) => {
    setEditing(member);
    setForm({
      username: member.username,
      fullName: member.fullName,
      email: member.email ?? '',
      role: member.role,
      staffCategory: member.staffCategory ?? null,
      status: member.status,
      serviceIds: member.serviceIds ?? [],
      password: '',
    });
    setFormError('');
    setOpen(true);
  };

  const toggleService = (serviceId: string) => {
    setForm((previous) => ({
      ...previous,
      serviceIds: previous.serviceIds.includes(serviceId)
        ? previous.serviceIds.filter((value) => value !== serviceId)
        : [...previous.serviceIds, serviceId],
    }));
  };

  const copyPassword = async () => {
    if (!revealed) return;
    try {
      await navigator.clipboard.writeText(revealed.password);
      toast.success('Temporary password copied.');
    } catch {
      toast.error('Could not copy — select the password manually.');
    }
  };

  const rows = query.data?.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Team & access"
        subtitle="Accounts, roles and service scopes. New accounts sign in with the default password you set, then choose their own."
        actions={
          <Button variant="gold" icon={<Plus size={16} />} onClick={openCreate}>
            New account
          </Button>
        }
      />

      <Card>
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <input
            className="input"
            style={{ maxWidth: 280 }}
            placeholder="Search name, username or email…"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <select className="select" style={{ maxWidth: 170 }} value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value); setPage(1); }}>
            <option value="">All roles</option>
            <option value="admin">Administrators</option>
            <option value="manager">Managers</option>
            <option value="staff">Staff</option>
          </select>
          <select className="select" style={{ maxWidth: 200 }} value={staffCategoryFilter} onChange={(event) => { setStaffCategoryFilter(event.target.value); setPage(1); }}>
            <option value="">All staff categories</option>
            <option value="partnership">Partnership</option>
            <option value="business_development">Business Development</option>
            <option value="unassigned">Unassigned staff</option>
          </select>
          <select className="select" style={{ maxWidth: 170 }} value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={() => void query.refetch()}>
            Refresh
          </Button>
        </div>

        {query.isLoading ? (
          <Loader label="Loading team…" />
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <DataTable<TeamUser>
              columns={[
                {
                  key: 'fullName',
                  header: 'Member',
                  render: (row) => (
                    <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                      <Avatar name={row.fullName} size="sm" src={row.photoData} />
                      <div>
                        <strong>{row.fullName}</strong>
                        <div className="sub-cell">@{row.username}</div>
                      </div>
                    </div>
                  ),
                },
                { key: 'email', header: 'Email', render: (row) => row.email ?? '—' },
                { key: 'role', header: 'Role', render: (row) => <Badge tone={ROLE_TONE[row.role]}>{row.role}</Badge> },
                {
                  key: 'staffCategory',
                  header: 'Staff category',
                  render: (row) => row.role === 'staff'
                    ? row.staffCategory
                      ? <Badge tone={STAFF_CATEGORY_TONES[row.staffCategory]}>{STAFF_CATEGORY_LABELS[row.staffCategory]}</Badge>
                      : <span className="muted small">Unassigned</span>
                    : <span className="muted">—</span>,
                },
                {
                  key: 'services',
                  header: 'Service scope',
                  render: (row) =>
                    row.serviceIds?.length ? (
                      <div className="row" style={{ gap: 5 }}>
                        {row.serviceIds.map((serviceId) => (
                          <Badge key={serviceId} tone="slate">
                            {lookups.services.find((option) => String(option.value) === serviceId)?.label ?? serviceId}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="muted small">{row.role === 'staff' ? 'No service access' : 'All services'}</span>
                    ),
                },
                { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
                {
                  key: 'lastLoginAt',
                  header: 'Last sign-in',
                  render: (row) => (row.lastLoginAt ? formatDateTime(row.lastLoginAt) : <span className="muted">Never</span>),
                },
                {
                  key: 'mustChangePassword',
                  header: 'Password',
                  render: (row) =>
                    row.mustChangePassword ? <Badge tone="amber">Change required</Badge> : <Badge tone="green">Set by user</Badge>,
                },
              ]}
              rows={rows}
              emptyTitle="No team members found"
              emptyDescription="Adjust the filters or create a new account."
              actions={(row) => (
                <>
                  <button type="button" className="icon-btn" title="Edit account" aria-label="Edit account" onClick={() => openEdit(row)}>
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Reset password"
                    aria-label="Reset password"
                    onClick={() => setResetting(row)}
                  >
                    <KeyRound size={15} />
                  </button>
                </>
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
        open={open}
        title={editing ? 'Edit team member' : 'New team member'}
        subtitle={editing ? `@${editing.username}` : 'Set the password this employee uses to sign in, or leave it blank to generate one.'}
        onClose={() => {
          setOpen(false);
          setEditing(null);
        }}
        wide
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false);
                setEditing(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="gold"
              loading={saveUser.isPending}
              onClick={() => {
                setFormError('');
                saveUser.mutate();
              }}
            >
              {editing ? 'Save changes' : 'Create account'}
            </Button>
          </>
        }
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            saveUser.mutate();
          }}
        >
          <Field label="Username" required={!editing} hint="Lowercase letters, numbers, dot, dash or underscore.">
            <input
              className="input"
              value={form.username}
              required={!editing}
              minLength={3}
              maxLength={30}
              pattern="[a-z0-9._-]+"
              disabled={Boolean(editing)}
              onChange={(event) => setForm({ ...form, username: event.target.value.toLowerCase() })}
              placeholder="e.g. jane.doe"
            />
          </Field>
          <Field label="Full name" required>
            <input className="input" value={form.fullName} required minLength={2} maxLength={150} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field label="Role" required>
            <select
              className="select"
              value={form.role}
              onChange={(event) => {
                const role = event.target.value as Role;
                setForm({ ...form, role, staffCategory: role === 'staff' ? form.staffCategory : null });
              }}
            >
              <option value="staff">Staff</option>
              <option value="manager">Manager</option>
              <option value="admin">Administrator</option>
            </select>
          </Field>
          {form.role === 'staff' ? (
            <Field label="Staff category" hint="Optional team category; this does not change access permissions.">
              <select
                className="select"
                value={form.staffCategory ?? ''}
                onChange={(event) => setForm({ ...form, staffCategory: (event.target.value || null) as StaffCategory | null })}
              >
                <option value="">Unassigned</option>
                <option value="partnership">Partnership</option>
                <option value="business_development">Business Development</option>
              </select>
            </Field>
          ) : null}
          <Field label="Status">
            <select
              className="select"
              value={form.status}
              disabled={currentUser?.id === editing?.id}
              onChange={(event) => setForm({ ...form, status: event.target.value as 'active' | 'inactive' })}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
          {!editing ? (
            <Field label="Default password" hint="At least 10 characters. The employee signs in with this and sets their own after first sign-in.">
              <input
                className="input"
                type="password"
                minLength={10}
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                placeholder="Generated if left blank"
              />
            </Field>
          ) : null}
          <Field label="Service scope" className="span-2" hint="Staff see only selected services. Leave empty for no service access.">
            <div className="grid-2">
              {lookups.services.map((service) => (
                <label key={service.value} className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.serviceIds.includes(String(service.value))}
                    onChange={() => toggleService(String(service.value))}
                  />
                  {service.label}
                </label>
              ))}
            </div>
          </Field>
          {formError ? <p className="form-error span-2">{formError}</p> : null}
        </form>
      </Modal>

      <Modal
        open={Boolean(resetting)}
        title="Reset password"
        subtitle={resetting ? `Generate a new temporary password for @${resetting.username}?` : undefined}
        onClose={() => setResetting(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetting(null)}>
              Cancel
            </Button>
            <Button
              variant="gold"
              icon={<ShieldCheck size={15} />}
              loading={resetPassword.isPending}
              onClick={() => resetting && resetPassword.mutate(resetting)}
            >
              Reset password
            </Button>
          </>
        }
      >
        <p className="confirm-message">
          All active sessions for this account will be signed out. The user must set a new password at their next sign-in.
        </p>
      </Modal>

      <Modal
        open={Boolean(revealed)}
        title="Temporary password"
        subtitle="Copy this now — it is shown only once."
        onClose={() => setRevealed(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRevealed(null)}>
              Done
            </Button>
            <Button variant="gold" icon={<Copy size={15} />} onClick={() => void copyPassword()}>
              Copy password
            </Button>
          </>
        }
      >
        <div className="kv">
          <dt>Username</dt>
          <dd>@{revealed?.username}</dd>
          <dt>Temporary password</dt>
          <dd>
            <code style={{ fontSize: 14, letterSpacing: '0.04em' }}>{revealed?.password}</code>
          </dd>
        </div>
        <p className="muted small mt-16">
          Share this over a secure channel. The user will be required to change it immediately after signing in.
        </p>
      </Modal>
    </div>
  );
}
