PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;
ALTER TABLE client_organization_users ADD COLUMN revoked_at TEXT;
ALTER TABLE client_organization_users ADD COLUMN revoked_by TEXT REFERENCES users(id);
ALTER TABLE client_organization_projects ADD COLUMN revoked_at TEXT;
ALTER TABLE client_organization_projects ADD COLUMN revoked_by TEXT REFERENCES users(id);
CREATE INDEX IF NOT EXISTS idx_client_users_active ON client_organization_users(user_id,organization_id,revoked_at);
CREATE INDEX IF NOT EXISTS idx_client_projects_active ON client_organization_projects(project_id,organization_id,revoked_at);
CREATE TABLE IF NOT EXISTS cast_materials (
 id TEXT PRIMARY KEY, resource_id TEXT NOT NULL REFERENCES resources(id), project_id TEXT NOT NULL REFERENCES projects(id),
 title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', material_type TEXT NOT NULL DEFAULT 'Production material', reference TEXT NOT NULL DEFAULT '',
 assigned_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cast_materials_resource ON cast_materials(resource_id,project_id,created_at);
CREATE TABLE IF NOT EXISTS cast_contracts (
 id TEXT PRIMARY KEY, resource_id TEXT NOT NULL REFERENCES resources(id), project_id TEXT NOT NULL REFERENCES projects(id),
 reference TEXT NOT NULL, status TEXT NOT NULL, starts_on TEXT, ends_on TEXT, summary TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cast_contracts_resource ON cast_contracts(resource_id,project_id);
CREATE TABLE IF NOT EXISTS cast_payments (
 id TEXT PRIMARY KEY, resource_id TEXT NOT NULL REFERENCES resources(id), project_id TEXT NOT NULL REFERENCES projects(id),
 payment_date TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>=0), currency TEXT NOT NULL DEFAULT 'UGX', status TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cast_payments_resource ON cast_payments(resource_id,project_id,payment_date);
PRAGMA user_version=6;
COMMIT;
