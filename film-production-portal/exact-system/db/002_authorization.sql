PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS custom_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS role_assignments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL,
  assigned_by TEXT NOT NULL REFERENCES users(id),
  assigned_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS role_assignment_active_unique
  ON role_assignments(user_id, role_key) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS permission_grants (
  id TEXT PRIMARY KEY,
  subject_type TEXT NOT NULL CHECK(subject_type IN ('user','custom_role')),
  subject_id TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK(scope_type IN ('company','project','department','individual_record')),
  scope_id TEXT NOT NULL,
  effect TEXT NOT NULL CHECK(effect IN ('allow','deny')),
  granted_by TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS permission_grants_lookup
  ON permission_grants(subject_type, subject_id, action, resource_type, scope_type, scope_id, effect, revoked_at);
CREATE UNIQUE INDEX IF NOT EXISTS permission_grants_active_unique
  ON permission_grants(subject_type, subject_id, action, resource_type, scope_type, scope_id, effect)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS finance_approval_exceptions (
  id TEXT PRIMARY KEY,
  scope_type TEXT NOT NULL CHECK(scope_type IN ('project','company')),
  scope_id TEXT NOT NULL,
  approver_user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  configured_by TEXT NOT NULL REFERENCES users(id),
  configured_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_by TEXT REFERENCES users(id),
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS finance_exception_lookup
  ON finance_approval_exceptions(scope_type, scope_id, approver_user_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS finance_approval_exception_events (
  id TEXT PRIMARY KEY,
  exception_id TEXT NOT NULL REFERENCES finance_approval_exceptions(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK(action IN ('configure','revoke','use')),
  transaction_id TEXT REFERENCES transactions(id),
  occurred_at TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}'
);

ALTER TABLE transactions ADD COLUMN approved_exception_id TEXT REFERENCES finance_approval_exceptions(id);
PRAGMA user_version = 2;
CREATE UNIQUE INDEX IF NOT EXISTS finance_exception_active_unique
  ON finance_approval_exceptions(scope_type, scope_id, approver_user_id)
  WHERE revoked_at IS NULL;
