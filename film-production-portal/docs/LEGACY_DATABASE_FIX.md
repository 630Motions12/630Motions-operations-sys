# Legacy SQLite database compatibility fix

Older FPMS databases may have a `users` table without the `active` column. The updated login and password-reset code expects that column.

At startup, FPMS now checks `PRAGMA table_info(users)`. If `active` is missing, it adds the column using `ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1`. Existing users remain active, and usernames, roles, password hashes, salts, workspace JSON, and production records are preserved.

The migration runs before `--reset-admin-password`. A regression test verifies migration of an old-style database, preservation of the existing credentials, and successful password reset. The complete API test suite now contains 17 passing tests.

After extracting the updated package, stop any running FPMS server and run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Start-FPMS.ps1" -ResetAdminPassword
```

Enter a password of at least 12 characters, then run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Start-FPMS.ps1" -RunTests
```
