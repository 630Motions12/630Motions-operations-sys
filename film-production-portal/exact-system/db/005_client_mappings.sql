PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS client_organizations (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS client_organization_users (
 organization_id TEXT NOT NULL REFERENCES client_organizations(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 verified_by TEXT NOT NULL REFERENCES users(id), verified_at TEXT NOT NULL,
 PRIMARY KEY(organization_id,user_id)
);
CREATE TABLE IF NOT EXISTS client_organization_projects (
 organization_id TEXT NOT NULL REFERENCES client_organizations(id) ON DELETE CASCADE,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 verified_by TEXT NOT NULL REFERENCES users(id), verified_at TEXT NOT NULL,
 PRIMARY KEY(organization_id,project_id)
);
PRAGMA user_version=5;
