ALTER TABLE sessions ADD COLUMN workspace_subject_type TEXT;
ALTER TABLE sessions ADD COLUMN workspace_subject_id TEXT;
ALTER TABLE sessions ADD COLUMN workspace_scope_type TEXT;
ALTER TABLE sessions ADD COLUMN workspace_scope_id TEXT;
PRAGMA user_version = 3;
