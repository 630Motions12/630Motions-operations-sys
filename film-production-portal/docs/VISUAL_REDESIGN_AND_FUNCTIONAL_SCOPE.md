# 630 Motions FPMS — Visual redesign and functional scope

## Visual direction
The supplied reference is a collage of several different production and finance interfaces. The application now uses one consistent visual language based on the dark scheduling, budget and production-management references:

- Deep navy workspace and fixed left navigation.
- Gold primary actions and status accents, with blue/green/red status indicators.
- Dense, readable data tables and finance panels.
- Responsive layout for desktop, tablet and phone.
- A production calendar card view populated from saved shoot-day records.
- A matching sign-in overlay and branded 630 Motions workspace header.

This is a unified interpretation of the references, not a pixel-identical clone of every separate screenshot in the collage.

## Functional areas available in this package

- Authentication against the local Python/SQLite server, with role checks on API routes.
- Shared workspace snapshot storage and browser-local recovery/JSON import-export.
- Project, cast, crew, equipment, location, contract, schedule, production, finance-register, post-production, campaign, issue and distribution records.
- Server-side location/time overlap checks when the workspace is saved.
- A double-entry ledger endpoint, trial balance, reconciliation records and closed-period posting guard.
- Server-generated summary PDF snapshots, browser print/PDF and CSV exports.
- Admin user creation, database backup/restore and legacy `users.active` schema migration.

## Important scope boundaries — not yet a production-certified ERP

The visual refresh does not make every workflow in the reference blueprint complete. These items remain future engineering work and must not be represented as completed:

1. The operational workspace is still stored as a JSON snapshot. The proposed normalized PostgreSQL schema and relational foreign keys have not been fully implemented.
2. Cast, crew and equipment assignments are not normalized scheduling records. Automated cross-project resource double-booking, leave and maintenance conflict checks are incomplete. Location/time overlaps are checked server-side.
3. Finance registers (expenses, invoices, commitments and payments) are not automatically posted and allocated to the ledger. The ledger endpoint is a separate accounting interface. Invoice-level partial payment allocation and full accrual accounting are not complete.
4. Approval steps and separation-of-duties controls are not implemented for every workflow. Do not treat register status labels as legally or financially sufficient approvals.
5. Post-production version history, file storage, review comments and formal approval evidence are not a complete digital asset management workflow.
6. The PDF service creates summary snapshots; it is not yet the full paginated report pack with all the layouts, charts, page controls and historical data cutoffs described in the blueprint.
7. The app is intended for local/private use. Public deployment needs HTTPS, secure managed secrets, private file storage, hardened hosting, monitoring, off-site backup and independent security review.

## Sample data
The initial browser seed records are illustrative examples. Replace them with verified 630 Motions records before relying on dashboard totals or reports. The database included in the ZIP is preserved; do not overwrite it with an empty database.

## Verification
- Python compilation: passed.
- JavaScript syntax check: passed.
- Automated API suite: 17 tests passed.
- The tests do not constitute full browser-based end-to-end testing or a security certification.
