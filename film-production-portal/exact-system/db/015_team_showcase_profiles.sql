PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

ALTER TABLE users ADD COLUMN profile_bio TEXT NOT NULL DEFAULT '';

CREATE TABLE project_team_media (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK(media_type IN ('image','video')),
  original_name TEXT NOT NULL,
  extension TEXT NOT NULL CHECK(extension IN ('jpg','jpeg','png','webp','mp4','webm')),
  mime_type TEXT NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp','video/mp4','video/webm')),
  byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 262144000),
  stored_name TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_hidden INTEGER NOT NULL DEFAULT 0 CHECK(is_hidden IN (0,1)),
  archived_at TEXT,
  archived_by TEXT REFERENCES users(id)
);
CREATE INDEX project_team_media_project ON project_team_media(project_id,user_id,archived_at,uploaded_at DESC);

DROP INDEX upload_sessions_expiry;
ALTER TABLE upload_sessions RENAME TO upload_sessions_v14;
CREATE TABLE upload_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  target_type TEXT NOT NULL CHECK(target_type IN ('delivery','poster','team_media')),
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
INSERT INTO upload_sessions SELECT * FROM upload_sessions_v14;
DROP TABLE upload_sessions_v14;
CREATE INDEX upload_sessions_expiry ON upload_sessions(expires_at);

PRAGMA user_version = 15;
COMMIT;
