PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

CREATE TABLE shared_resources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('Documents & Templates','Scripts & Pre-production','Creative Assets','Production Guides & Training','Equipment & Technical References','Archives')),
  visibility TEXT NOT NULL CHECK(visibility IN ('company','project','restricted')),
  project_id TEXT REFERENCES projects(id),
  description TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  owner_user_id TEXT REFERENCES users(id),
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  usage_instructions TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL DEFAULT '',
  license_expires_on TEXT,
  current_version INTEGER NOT NULL DEFAULT 1 CHECK(current_version > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived','deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  archived_by TEXT REFERENCES users(id),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id),
  CHECK((visibility='project' AND project_id IS NOT NULL) OR (visibility IN ('company','restricted')))
);
CREATE INDEX shared_resources_browse ON shared_resources(status,visibility,project_id,category,updated_at DESC);
CREATE INDEX shared_resources_uploader ON shared_resources(uploaded_by,status,created_at DESC);
CREATE INDEX shared_resources_owner ON shared_resources(owner_user_id,status);

CREATE TABLE shared_resource_versions (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL REFERENCES shared_resources(id),
  version_number INTEGER NOT NULL CHECK(version_number > 0),
  original_name TEXT NOT NULL,
  extension TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size > 0),
  stored_name TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  version_notes TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  UNIQUE(resource_id,version_number)
);
CREATE INDEX shared_resource_versions_history ON shared_resource_versions(resource_id,version_number DESC);

CREATE TABLE shared_resource_acl (
  resource_id TEXT NOT NULL REFERENCES shared_resources(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK(subject_type IN ('user','role')),
  subject_id TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(resource_id,subject_type,subject_id)
);
CREATE INDEX shared_resource_acl_subject ON shared_resource_acl(subject_type,subject_id,resource_id);

CREATE TABLE shared_resource_favorites (
  resource_id TEXT NOT NULL REFERENCES shared_resources(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(resource_id,user_id)
);

CREATE TABLE shared_resource_upload_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  resource_id TEXT REFERENCES shared_resources(id),
  metadata_json TEXT NOT NULL,
  original_name TEXT NOT NULL,
  extension TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  expected_size INTEGER NOT NULL CHECK(expected_size > 0),
  received_size INTEGER NOT NULL DEFAULT 0 CHECK(received_size >= 0),
  temp_name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX shared_resource_upload_expiry ON shared_resource_upload_sessions(expires_at);

PRAGMA user_version = 16;
COMMIT;



