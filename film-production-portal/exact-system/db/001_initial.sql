PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('company_admin','producer','production_manager','finance','department_lead','crew','client_reviewer')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('Feature films and series','Documentaries and short films','Commercial and client productions','Recurring content and sports coverage')),
  producer TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'Development',
  start_date TEXT, target_date TEXT, approved_budget INTEGER NOT NULL DEFAULT 0 CHECK(approved_budget >= 0),
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','On hold','Closed')),
  brief TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS project_memberships (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(project_id,user_id)
);
CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('Cast','Crew','Equipment','Location','Vendor','Other')),
  contact TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Active', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), resource_id TEXT NOT NULL REFERENCES resources(id),
  starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, activity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Planned' CHECK(status IN ('Planned','Confirmed','Completed','Cancelled')),
  created_at TEXT NOT NULL, CHECK(ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS call_sheets (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), shoot_date TEXT NOT NULL,
  call_time TEXT NOT NULL, wrap_time TEXT, location_id TEXT REFERENCES resources(id), emergency_info TEXT NOT NULL DEFAULT '',
  safety_notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Draft', created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shot_logs (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), shoot_date TEXT NOT NULL,
  scene TEXT NOT NULL, shot_number TEXT NOT NULL, take_number INTEGER NOT NULL CHECK(take_number > 0),
  camera_card TEXT NOT NULL DEFAULT '', media_checksum TEXT NOT NULL DEFAULT '', backup_status TEXT NOT NULL DEFAULT 'Pending',
  notes TEXT NOT NULL DEFAULT '', created_by TEXT REFERENCES users(id), verified_by TEXT REFERENCES users(id), verified_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS project_documents (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), title TEXT NOT NULL,
  document_type TEXT NOT NULL DEFAULT 'Other', link TEXT NOT NULL DEFAULT '', created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS budget_change_requests (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), requested_budget INTEGER NOT NULL CHECK(requested_budget >= 0),
  reason TEXT NOT NULL, requested_by TEXT NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'Pending',
  decided_by TEXT REFERENCES users(id), decided_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_resource_time ON bookings(resource_id, starts_at, ends_at, status);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), kind TEXT NOT NULL CHECK(kind IN ('Task','Milestone','Issue','Risk','Post-production')),
  title TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '', due_date TEXT, status TEXT NOT NULL DEFAULT 'Not started', details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('Income','Expense','Commitment')), category TEXT NOT NULL,
  description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount >= 0), paid_amount INTEGER NOT NULL DEFAULT 0 CHECK(paid_amount >= 0 AND paid_amount <= amount),
  payment TEXT NOT NULL DEFAULT 'Planned' CHECK(payment IN ('Paid','Outstanding','Part-paid','Planned')),
  created_by TEXT REFERENCES users(id), approved_by TEXT REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
  due_date TEXT, version TEXT NOT NULL DEFAULT 'v1', link TEXT NOT NULL DEFAULT '', approver TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Planned' CHECK(status IN ('Planned','In progress','In review','Approved','Delivered')),
  approved_by TEXT, approved_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY, actor_id TEXT REFERENCES users(id), action TEXT NOT NULL, entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL, project_id TEXT, detail TEXT NOT NULL DEFAULT '{}', occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_project_time ON audit_events(project_id, occurred_at);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
PRAGMA user_version = 1;



