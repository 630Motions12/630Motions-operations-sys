ALTER TABLE shared_resource_upload_sessions ADD COLUMN completed_resource_id TEXT REFERENCES shared_resources(id);
ALTER TABLE shared_resource_upload_sessions ADD COLUMN completed_version_number INTEGER;
ALTER TABLE shared_resource_upload_sessions ADD COLUMN completed_at TEXT;
PRAGMA user_version = 17;
