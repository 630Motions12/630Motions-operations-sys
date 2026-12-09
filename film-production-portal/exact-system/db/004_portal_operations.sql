PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS creative_change_requests (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), title TEXT NOT NULL,
 description TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Approved','Rejected')),
 submitted_by TEXT NOT NULL REFERENCES users(id), decided_by TEXT REFERENCES users(id), decided_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS work_reports (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), project_id TEXT NOT NULL REFERENCES projects(id),
 submitted_by TEXT NOT NULL REFERENCES users(id), report TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS resource_requests (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), requested_by TEXT NOT NULL REFERENCES users(id),
 resource_type TEXT NOT NULL, description TEXT NOT NULL, starts_at TEXT, ends_at TEXT,
 status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Approved','Rejected','Fulfilled')), created_at TEXT NOT NULL,
 CHECK(ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS cast_profiles (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 resource_id TEXT NOT NULL UNIQUE REFERENCES resources(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cast_availability (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
 CHECK(ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS cast_attendance (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 project_id TEXT NOT NULL REFERENCES projects(id), call_sheet_id TEXT REFERENCES call_sheets(id),
 attendance_date TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('Expected','Present','Late','Absent')),
 recorded_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
 UNIQUE(user_id,project_id,attendance_date)
);
CREATE TABLE IF NOT EXISTS resource_assignments (
 id TEXT PRIMARY KEY, resource_id TEXT NOT NULL REFERENCES resources(id), project_id TEXT REFERENCES projects(id),
 assigned_to TEXT REFERENCES users(id), details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Active'
 CHECK(status IN ('Active','Released')), created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS resource_maintenance (
 id TEXT PRIMARY KEY, resource_id TEXT NOT NULL REFERENCES resources(id), description TEXT NOT NULL,
 starts_at TEXT NOT NULL, ends_at TEXT, status TEXT NOT NULL DEFAULT 'Scheduled'
 CHECK(status IN ('Scheduled','In progress','Completed','Cancelled')),
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
 CHECK(ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS resource_assignment_resource ON resource_assignments(resource_id,status);
CREATE INDEX IF NOT EXISTS resource_maintenance_resource ON resource_maintenance(resource_id,status,starts_at);
PRAGMA user_version=4;
