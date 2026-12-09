# 630 Motions — Unified Operations & Client Collaboration

A full-stack TypeScript system combining the 630 Motions operations, finance and payroll platform, team collaboration, and the film production portal.

- **Frontend:** React 19, TypeScript, Vite, React Router and TanStack Query
- **Backend:** Node.js, Express 5, TypeScript, Knex and PostgreSQL (Neon)
- **Authentication:** JWT access tokens and rotating HttpOnly refresh cookies
- **No sample records:** no users, clients, projects, invoices, employees or other business records are preloaded

## Features

- Daily staff service checklists with N/A responses and weekly per-staff management summaries
- Clients, projects, task allocation, task comments and notifications
- Public client feedback links for individual projects
- Manager feedback inbox, assignment, status tracking and internal replies
- Developer project updates published immediately to the client link
- Quotations, invoices, receipts, finance and overheads
- Equipment register and hires
- Employees, attendance, leave and Uganda payroll
- Role-based access, service scopes, approvals and audit history

## Roles

- **Administrator:** full access, team accounts, settings, approvals and audit
- **Manager:** projects, tasks, client links, feedback inbox, commercial records, payroll preparation and reports
- **Staff:** assigned tasks, accessible projects, comments, status updates, client-facing project updates and daily checklists for assigned services

Staff accounts can optionally be categorized as **Partnership** or **Business Development** in Team & access. Categories are descriptive only: they do not grant permissions and are separate from roles and service scopes. Existing staff remain unassigned until an administrator selects a category.

Client feedback links are public capability links. Clients do not need an account. Only the project name, description, published updates and feedback form are exposed.

## Daily and weekly checklists

Every active staff account must have at least one assigned service team. Staff complete one checklist per assigned service each working day, can mark inapplicable controls as N/A, and must close or mark N/A all Finance & Administration controls before submitting. Submitted staff reports are locked; managers can review and edit them.

Managers and administrators use **Daily coverage** to monitor every staff member and **Weekly summaries** to see each person’s consolidated Monday–Friday reports, briefing answers, blockers and client follow-ups. A completion notification is sent once after all five daily reports for each assigned service are submitted. Daily and weekly checklist CSV exports are available in Reports.

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- PostgreSQL 15+ (Neon recommended)
- Node.js 22 or newer for the one-time SQLite data import

## Install

From the project directory in PowerShell:

```powershell
npm install
Copy-Item server\.env.example server\.env
notepad server\.env
```

Set the pooled PostgreSQL connection string from Neon in `DATABASE_URL` and keep `server/.env` private. Set long, different values for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.

## PostgreSQL alignment and existing data

The CRM and film portal now use the same TypeScript/Express application and PostgreSQL connection. Film records use dedicated `film_*` tables, separate film logins and role checks. The film screens and styles remain in place and open under `/film-production/`.

The CRM’s existing MySQL records and the film portal’s existing SQLite records have not been copied yet. Keep both source files/databases and their backups intact until the Neon import is completed and verified. The old Python FPMS server is retained only as a recovery reference; the new portal frontend and API are TypeScript.

## Database and first administrator

```powershell
npm run db:migrate
npm run db:catalog
```

For an existing CRM and film system, run the importer after `db:migrate` and before the first production login:

```powershell
npm run db:import-existing
```

The importer reads the source CRM MySQL connection from the existing `MYSQL_*` entries in `server/.env` and the current `film-production-portal/data/fpms.sqlite3` database. It imports CRM records and film users, workspace data, audits, finance entries and related records into Neon. It preserves existing account password hashes, skips MySQL migration bookkeeping, and refuses to write if any application table in Neon already contains records. It does not import old SQLite backup files. Keep the source databases and their backups unchanged until you have checked the imported data and login access.

For a brand-new empty system, use `db:catalog` and create the first administrator as described below; do not run the existing-data importer.

`db:catalog` installs only service lines, checklist templates and checklist prompts. It is safe to run more than once and never creates accounts or business records.

Set these values in `server/.env`, replacing every placeholder:

```dotenv
INITIAL_ADMIN_USERNAME=your-username
INITIAL_ADMIN_NAME=Your full name
INITIAL_ADMIN_PASSWORD=your-strong-temporary-password
```

Then create the first administrator once:

```powershell
npm run db:setup-admin
```

The password must contain at least 10 characters, a letter and a number. Setup is refused after any user exists. The administrator must change the temporary password at first sign-in. Remove the three `INITIAL_ADMIN_*` lines from `.env` after setup.

## Run

Development:

```powershell
npm run dev
```

- Client: `http://localhost:5173`
- API: `http://localhost:4000`

Production build and start:

```powershell
npm run build
$env:NODE_ENV="production"
npm start
```

The production API serves the compiled client from `client/dist`. Use HTTPS and set `COOKIE_SECURE=true` in production.

### Film production portal

The film portal is served by the unified TypeScript backend and opens at `/film-production/` on the same host as the CRM. Its API uses `/api/film/*` and stores production workspace data in dedicated PostgreSQL tables. In development, `npm run dev` starts the CRM frontend on port 5173, the film frontend on port 5180, and the API on port 4000. The CRM Operations navigation continues to show the link only to administrators and users assigned to Photography & Videography (`photo`) or Film Production (`film`).

On Windows, start all three development servers with:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\film-production-portal\Start-FPMS.ps1"
```

The film development frontend is available at `http://localhost:5173/film-production/` through the CRM frontend proxy. The production build serves both applications from one Node.js API process.

### Shared team system

The CRM Operations navigation also links to the separate shared team system for administrators and users assigned to Software Development (`software`) or Website Services (`website`). Its default URL is port 4100 on the same host; configure `VITE_SHARED_SYSTEM_URL` in `client/.env.local` for another deployment and rebuild the client. The CRM and shared system retain separate accounts and databases; this link does not provide single sign-on.

## Production deployment on an Index Hosting VPS

Use an Index Hosting VPS with Ubuntu, Node.js 20 or newer, Nginx and PM2. Keep the API port private behind Nginx and use Neon PostgreSQL for both applications.

1. Upload the project to `/opt/630motions`.
2. Copy `deploy/env.production.example` to `server/.env`, replace every placeholder (including the Neon PostgreSQL URL) and restrict its permissions:

   ```bash
   cp deploy/env.production.example server/.env
   chmod 600 server/.env
   ```

3. Set `CLIENT_ORIGIN` to the exact HTTPS domain, keep `COOKIE_SECURE=true`, set `TRUST_PROXY=1`, and generate different JWT secrets with `openssl rand -hex 48`.
4. Run the deployment script:

   ```bash
   chmod +x deploy/install.sh
   npm run deploy
   ```

   The script installs locked dependencies, builds both applications, applies migrations, installs the checklist catalog and starts PM2 using `deploy/ecosystem.config.cjs`.
5. For a brand-new empty database, set the commented `INITIAL_ADMIN_*` values in `server/.env`, run `npm run db:setup-admin`, then remove those values from the file.
6. Enable PM2 on reboot:

   ```bash
   sudo pm2 startup
   ```

7. Copy `deploy/nginx.conf.example` to the Nginx sites directory, replace `portal.example.com` with the real domain, test the configuration and reload Nginx.
8. Install HTTPS with `sudo certbot --nginx -d your-domain.example`.
9. Confirm `https://your-domain.example/api/health` and `/api/film/health` return healthy responses, then create fresh project feedback links from the production portal.

When moving an existing database, import a trusted SQL backup before starting the application and do not run `db:setup-admin`. Existing password hashes and records are preserved. Generate new production feedback links instead of sharing old `localhost` links.

### Database backups

Backups are written to `server/var/backups` with owner-only permissions. The default retention is 14 backups.

```bash
npm run db:backup
```

To schedule a daily backup as the application user, add a cron entry such as:

```cron
0 2 * * * cd /opt/630motions && npm run db:backup >> server/var/backups/backup.log 2>&1
```

Restoring overwrites the configured database, so take a fresh backup first and restore only a trusted SQL file:

```bash
npm run db:restore -- server/var/backups/630motions-YYYYMMDDTHHMMSSZ.sql --yes
```

Set `PG_DUMP_PATH`, `PSQL_PATH` or `BACKUP_RETENTION` in `server/.env` when the defaults are not suitable. Never commit `.env` files or database backups.

## Client feedback workflow

1. A manager opens **Projects → Client link**.
2. Create or rotate the link and copy it. The raw token is shown only once; rotating invalidates the previous link.
3. Share the link with the client.
4. The client can read published project updates and submit feedback without signing in.
5. Managers receive an in-app notification and review the item in **Client feedback**.
6. Assign feedback, change its status and add internal replies. Internal replies are never shown on the public page.

Staff can publish project updates for projects they own, created, are assigned to, or can access through their service scope. Updates are visible to the client immediately.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run API and client together |
| `npm run typecheck` | Strict TypeScript checks |
| `npm test` | Backend tests |
| `npm run build` | Production client and server builds |
| `npm run db:migrate` | Apply schema migrations |
| `npm run db:catalog` | Idempotently install operational checklist configuration |
| `npm run db:setup-admin` | Create the first administrator on an empty database |
| `npm run db:check` | Check connectivity, migrations and table counts |
| `npm run db:backup` | Create a database backup with retention |
| `npm run db:restore -- <file> --yes` | Restore a trusted database backup |
| `npm run deploy` | Build, migrate and restart the production PM2 process |
| `npm run verify` | Check schema, administrator, health endpoint and authentication guard |

Automatic database reset is intentionally disabled. To start over, create a separate database rather than deleting existing records.

## Security

- Public tokens contain 32 random bytes; only SHA-256 hashes are stored
- Link rotation and revocation invalidate previous public links
- Public endpoints are rate-limited and send `Referrer-Policy: no-referrer`
- Staff permissions are enforced on the server, not only in the interface
- Passwords use bcrypt and temporary passwords must be changed
- Sensitive authenticated mutations are written to the audit trail

## Project structure

```text
client/src/api/         Frontend HTTP API client
client/src/components/  Shared React components
client/src/lib/         Shared frontend helpers and types
client/                 React + TypeScript frontend
server/                 Express + TypeScript API
  src/controllers/      HTTP controller that mounts API feature modules
  src/modules/          Operations, collaboration and workflow feature modules
  src/services/         Shared application services
  src/db/migrations/    Database schema migrations
  src/scripts/          Migration, catalog, administrator setup, backup and verification scripts
  tests/                Vitest tests
deploy/                 Production environment, PM2 and Nginx templates
package.json            npm workspaces and root commands
```
