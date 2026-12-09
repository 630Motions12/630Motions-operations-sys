PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

-- Account primary role is a profile label. Project permissions remain controlled by scoped assignments.
ALTER TABLE users ADD COLUMN primary_role_key TEXT NOT NULL DEFAULT 'crew';
UPDATE users SET primary_role_key=role
 WHERE role IN ('company_admin','producer','production_manager','finance','department_lead','crew','client_reviewer');

-- Existing role assignments remain active. New controls add a reversible hold and optional date window.
ALTER TABLE role_assignments ADD COLUMN status TEXT NOT NULL DEFAULT 'Active'
 CHECK(status IN ('Active','Suspended','Expired'));
ALTER TABLE role_assignments ADD COLUMN starts_at TEXT;
ALTER TABLE role_assignments ADD COLUMN expires_at TEXT;
ALTER TABLE role_assignments ADD COLUMN expired_at TEXT;
ALTER TABLE role_assignments ADD COLUMN status_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE role_assignments ADD COLUMN updated_at TEXT;
UPDATE role_assignments SET starts_at=assigned_at,updated_at=assigned_at
 WHERE starts_at IS NULL OR updated_at IS NULL;

CREATE TABLE role_assignment_events (
 id TEXT PRIMARY KEY,
 assignment_id TEXT NOT NULL REFERENCES role_assignments(id),
 actor_id TEXT NOT NULL REFERENCES users(id),
 action TEXT NOT NULL CHECK(action IN ('created','edited','suspended','reactivated','revoked','expired')),
 reason TEXT NOT NULL DEFAULT '',
 before_json TEXT,
 after_json TEXT NOT NULL,
 occurred_at TEXT NOT NULL
);
CREATE INDEX role_assignment_history ON role_assignment_events(assignment_id,occurred_at DESC);
DROP INDEX IF EXISTS role_assignment_active_unique;
CREATE UNIQUE INDEX role_assignment_active_unique ON role_assignments(user_id,role_key,COALESCE(scope_type,''),COALESCE(scope_id,'')) WHERE revoked_at IS NULL AND status IN ('Active','Suspended');
CREATE INDEX role_assignment_status ON role_assignments(user_id,status,expires_at);

-- Read-only effective view makes holds and expiry apply consistently wherever assignments grant access.
CREATE VIEW active_role_assignments AS
 SELECT * FROM role_assignments
 WHERE revoked_at IS NULL AND status='Active'
   AND (starts_at IS NULL OR starts_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'));

PRAGMA user_version = 14;
COMMIT;
