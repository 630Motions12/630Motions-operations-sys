PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

-- Rebuild the compact legacy delivery register so its workflow can represent
-- submission and review independently from file uploads. Existing rows and
-- archive controls are copied without changing their identifiers.
DROP INDEX IF EXISTS deliveries_active_project;
CREATE TABLE deliveries_v12 (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL,
  due_date TEXT,
  version TEXT NOT NULL DEFAULT 'v1',
  link TEXT NOT NULL DEFAULT '',
  approver TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Planned' CHECK(status IN ('Not Started','Planned','In progress','Submitted for Review','In review','Changes Requested','Approved','Delivered','On Hold')),
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  is_hidden INTEGER NOT NULL DEFAULT 0 CHECK(is_hidden IN (0,1)),
  archived_at TEXT,
  archived_by TEXT REFERENCES users(id),
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Other',
  department TEXT NOT NULL DEFAULT '',
  assigned_user_id TEXT REFERENCES users(id),
  assigned_role TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  start_date TEXT,
  submitted_at TEXT,
  priority TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Low','Normal','High','Urgent')),
  reviewer_comments TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'project_team' CHECK(visibility IN ('project_team','selected_roles','management_only')),
  visibility_roles TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL DEFAULT ''
);
INSERT INTO deliveries_v12 (id,project_id,name,due_date,version,link,approver,status,approved_by,approved_at,created_at,is_hidden,archived_at,archived_by,updated_at)
SELECT id,project_id,name,due_date,version,link,approver,status,approved_by,approved_at,created_at,is_hidden,archived_at,archived_by,created_at FROM deliveries;
DROP TABLE deliveries;
ALTER TABLE deliveries_v12 RENAME TO deliveries;
CREATE INDEX deliveries_active_project ON deliveries(project_id,archived_at,is_hidden,due_date);
CREATE INDEX deliveries_assignment ON deliveries(project_id,assigned_user_id,assigned_role,status,due_date);

ALTER TABLE projects ADD COLUMN location_id TEXT REFERENCES resources(id);

CREATE TABLE delivery_files (
  id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL REFERENCES deliveries(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  asset_key TEXT NOT NULL DEFAULT 'primary',
  version_number INTEGER NOT NULL CHECK(version_number > 0),
  original_name TEXT NOT NULL,
  extension TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 2147483648),
  stored_name TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 1 CHECK(is_current IN (0,1)),
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  archived_at TEXT,
  archived_by TEXT REFERENCES users(id)
);
CREATE INDEX delivery_files_history ON delivery_files(delivery_id,version_number DESC,archived_at);
CREATE INDEX delivery_files_asset_history ON delivery_files(delivery_id,asset_key,version_number DESC,archived_at);

CREATE TABLE project_posters (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  version_number INTEGER NOT NULL CHECK(version_number > 0),
  original_name TEXT NOT NULL,
  extension TEXT NOT NULL CHECK(extension IN ('jpg','jpeg','png','webp')),
  mime_type TEXT NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
  byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 8388608),
  stored_name TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 1 CHECK(is_current IN (0,1)),
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  archived_at TEXT,
  archived_by TEXT REFERENCES users(id)
);
CREATE INDEX project_posters_history ON project_posters(project_id,version_number DESC,archived_at);

CREATE TABLE upload_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  target_type TEXT NOT NULL CHECK(target_type IN ('delivery','poster')),
  target_id TEXT NOT NULL,
  original_name TEXT NOT NULL,
  extension TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  expected_size INTEGER NOT NULL CHECK(expected_size > 0 AND expected_size <= 2147483648),
  received_size INTEGER NOT NULL DEFAULT 0 CHECK(received_size >= 0),
  temp_name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX upload_sessions_expiry ON upload_sessions(expires_at);

-- Legacy duplicates are retained; the location API normalizes names and uses
-- an IMMEDIATE transaction to prevent new duplicates without blocking migration.

PRAGMA user_version = 12;
COMMIT;
