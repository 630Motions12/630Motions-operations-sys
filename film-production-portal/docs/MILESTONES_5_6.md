# Milestones 5 & 6 — updated implementation

See `../README.md` for setup and limitations.

## Milestone 5
- Existing browser print/PDF and CSV reports retained.
- Authenticated `POST /api/reports/{type}` produces a valid downloadable PDF summary and persists a report snapshot (report type, filters, payload, generated-by, timestamp).
- `GET /api/reports/summary` provides server-derived counts and financial register totals.
- Current PDF output is a compact summary, not a fully paginated report pack.

## Milestone 6
- SQLite persistence with additive schema initialization, WAL, foreign keys and busy timeout.
- Existing workspace row is preserved during initialization.
- PBKDF2 password hashing, backwards verification for earlier 260k-round hashes, bearer sessions, role checks, login throttling, security headers and request limits.
- Admin user creation and password reset CLI.
- Workspace input validation and location/time overlap checks for schedule records.
- Finance ledger, trial balance, reconciliation snapshots and closed-period posting protection.
- Admin backup API/CLI and local CLI restore with a pre-restore copy.
- Windows PowerShell 5.1 launcher runs tests before server detection/startup.

## Verification
Run `python -m unittest discover -s tests -v`. The suite exercises authentication, authorization, workspace persistence, schedule conflict rejection, finance ledger posting, period locks, reconciliation, report PDF generation, admin user creation, backup, static-file allowlisting and legacy password verification.

## Explicit remaining scope
The workspace itself is still a JSON snapshot, not normalized entity tables. Finance register records are not automatically journal-posted. Resource-level cast/crew/equipment scheduling, detailed multi-page PDF packs, granular project permissions, HTTPS reverse proxy, production secrets management, off-site backup drills, monitoring and independent security review remain required before production deployment.
