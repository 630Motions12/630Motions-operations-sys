# Implementation specification

## Product principles
1. A project is the central operational entity. Department records must reference a project.
2. People are global identities; cast/crew roles are project-specific assignments.
3. Do not delete operational or financial records. Use void, cancelled, closed or superseded states with audit history.
4. Store currency as integer minor units or fixed-precision decimal; never use floating-point arithmetic for money.
5. Financial calculations run on the server and derive from approved source records.
6. Keep actual expenditure, cash payments, commitments, receivables and payables separate.
7. Every report records filters, reporting period, generation timestamp, generated-by user and snapshot/version identifier.
8. Authorization is checked server-side on every API request.

## Financial calculation definitions
- Approved budget: sum of lines belonging to the latest approved budget version.
- Commitments: valid approved commitments, excluding cancelled/released commitments.
- Actual expenditure: verified expenses or supplier invoices recognized under the selected accounting basis.
- Cash paid: successful outgoing payment transactions, net of reversals/refunds.
- Cash received: successful receipt transactions, net of refunds/reversals.
- Outstanding payable: approved supplier documents less allocations from successful payments.
- Outstanding receivable: approved customer invoices less allocations from successful receipts.
- Uncommitted budget: approved budget less active commitments.
- Budget variance: approved budget less actual expenditure (show forecast variance separately).
- Never add invoice amount and its settlement payment together as two expenses.

## Suggested API boundaries
- `/api/auth`
- `/api/projects`
- `/api/people/cast`
- `/api/people/crew`
- `/api/equipment`
- `/api/locations`
- `/api/contracts`
- `/api/scheduling/shoot-days`
- `/api/scheduling/availability`
- `/api/production/reports`
- `/api/finance/budgets`
- `/api/finance/commitments`
- `/api/finance/documents`
- `/api/finance/transactions`
- `/api/finance/reconciliation`
- `/api/post-production/tasks`
- `/api/marketing/campaigns`
- `/api/issues`
- `/api/reports`
- `/api/audit`

## Milestone acceptance criteria
### M1 — Foundation and frontend
Responsive modules, core registers, demo persistence, initial schema, navigation and forms.
### M2 — Scheduling
Resource assignment, availability query, time overlap validation, transactional booking, call sheet generation.
### M3 — Finance
Versioned budgets, commitment approvals, invoice/expense workflow, payment allocation, receipts, double-entry ledger, bank/mobile-money reconciliation, period locking and audit.
### M4 — Post and distribution
Versioned deliverables, review/approval chain, campaign tracking, festival and distribution records, revenue capture.
### M5 — Reporting
Server-generated PDF, consistent query services, report snapshots, access-controlled exports, repeated table headers, page numbering and print tests.
### M6 — Deployment
RBAC, security review, backups, restore test, integration and regression tests, monitoring, production deployment.


## Prototype additions in Milestones 2 and 3
The standalone frontend now includes expanded scheduling/production screens with scene logs, media logs, call-sheet essentials and daily report records, plus finance screens for budget lines, commitments, expense review, supplier invoice records and payments. These are local demo interactions only. They do not constitute backend validation, conflict locks, payment processing, double-entry accounting or secure approval workflows.
