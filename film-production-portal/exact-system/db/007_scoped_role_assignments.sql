PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

-- New built-in roles are scoped to a company or one named project.
-- Existing assignments are preserved with NULL scope and continue to rely on
-- their existing explicit permission grants; no access is inferred/backfilled.
ALTER TABLE role_assignments ADD COLUMN scope_type TEXT
  CHECK(scope_type IS NULL OR scope_type IN ('company','project'));
ALTER TABLE role_assignments ADD COLUMN scope_id TEXT;

-- Company-scoped legacy roles have an unambiguous safe default. Project roles
-- remain unscoped until an administrator chooses the exact project.
UPDATE role_assignments SET scope_type='company',scope_id='630-motions'
  WHERE scope_type IS NULL AND scope_id IS NULL AND revoked_at IS NULL
    AND role_key IN ('company_admin','resource_equipment_manager');

DROP INDEX IF EXISTS role_assignment_active_unique;
CREATE UNIQUE INDEX role_assignment_active_unique
  ON role_assignments(user_id, role_key, COALESCE(scope_type,''), COALESCE(scope_id,''))
  WHERE revoked_at IS NULL;

PRAGMA user_version = 7;
COMMIT;
