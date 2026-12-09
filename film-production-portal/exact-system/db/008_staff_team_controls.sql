PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK(must_change_password IN (0,1));
PRAGMA user_version = 8;
COMMIT;
