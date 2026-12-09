PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
ALTER TABLE users ADD COLUMN profile_photo_mime TEXT CHECK(profile_photo_mime IN ('image/jpeg','image/png','image/webp'));
ALTER TABLE users ADD COLUMN profile_photo_data BLOB;
PRAGMA user_version = 9;
COMMIT;
