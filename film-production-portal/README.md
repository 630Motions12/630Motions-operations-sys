# 630 Motions Film Production Portal

The CRM's **Film production portal** link opens the exact film management application supplied in `630_motions_film_management.zip`. Its UI files remain unchanged.

## Run with the CRM

From the monorepo root:

```powershell
npm run dev
```

The CRM runs at `http://127.0.0.1:3000`; the film application runs at `http://127.0.0.1:3001`. Use the Film production portal link in the CRM. Stop an older process occupying port 3000 or 3001 before starting the monorepo.

The film server needs Node.js 22.5 or newer. The Neon connection is read from the ignored local file `exact-system/.env.local`; its required settings are `FILM_DB_BACKEND=neon` and `FILM_DATABASE_URL`. Keep the connection string out of source control.

## Database and files

The film database has been migrated to the Neon project **FILM PRODUCTION SYSTEM**, database `neondb`. The startup adapter uses Neon for film API reads and writes. The original SQLite database remains under `exact-system/data/`; the pre-migration snapshot and table-count manifest are under `exact-system/data/backups/`.

Uploaded production files remain in the film application's local `data/private-production-files/` and `data/private-project-files/` folders. Film user accounts remain separate from CRM sign-in.
