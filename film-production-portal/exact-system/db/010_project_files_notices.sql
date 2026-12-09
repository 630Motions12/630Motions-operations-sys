PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS project_files (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  kind TEXT NOT NULL CHECK(kind IN ('script','document')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  original_name TEXT NOT NULL,
  extension TEXT NOT NULL CHECK(extension IN ('pdf','docx','txt')),
  mime_type TEXT NOT NULL CHECK(mime_type IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain')),
  byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 10485760),
  stored_name TEXT NOT NULL UNIQUE,
  version_number INTEGER NOT NULL CHECK(version_number > 0),
  is_current INTEGER NOT NULL DEFAULT 1 CHECK(is_current IN (0,1)),
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS project_files_visible ON project_files(project_id,kind,title,is_current,created_at);
CREATE TABLE IF NOT EXISTS project_notices (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Normal','Important','Urgent')),
  expires_at TEXT,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Published','Withdrawn')),
  author_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS project_notices_visible ON project_notices(project_id,status,expires_at,updated_at);
PRAGMA user_version = 10;
COMMIT;