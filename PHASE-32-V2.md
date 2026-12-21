# Sidex OS 2.0 · Guided onboarding and workflow improvements

Development baseline 0d88ac8. Phase 32 runs on the existing single-institution MERN application.

## Setup

Open the dashboard as Admin or Super Admin. The checklist appears above the overview and collapses by default after launch. Save the name and code, follow the links to the existing administration and registrar screens, then return to the dashboard. Refresh setup after edits in another tab.

- The checklist checks for at least one academic session, department, program, active faculty member, course, active student account and enrollment. Manual student registration counts alongside imported accounts. This is an initial readiness check. It cannot certify that every course has a complete roster, every member of staff is scheduled or a particular academic session is fully configured.
- Timetable and fees may be skipped independently. A timetable slot, an existing invoice or a saved fee template satisfies the corresponding check. A template contains up to twelve named lines stored as integer paise. The invoice form lets staff explicitly replace draft lines with the template. Saving a template never creates an invoice.
- Review requires all mandatory items and a decision on each optional item. Launch records a timestamp. The existing portal remains accessible throughout. A profile, template, skip or readiness change can require a new review. No invitation, deployment or payment is triggered.
- GET /api/setup returns progress and revision. PATCH /api/setup accepts the revision and a strict change object for profile, fees, skip, review or launch. Stale writes return 409. Changes use the registrar transaction lock and audit trail. GET /api/setup/fees returns template lines only to admins and accountants with invoice creation rights.
- MongoDB creates a single PortalSetup document on first save. No backfill, migration, added secret or new environment variable is required. Existing institutions enter their profile once. Existing academic, user and financial records remain in place. The display branding configured during Phase 31 is independent of this setup record.

## Workflows and tables

Registrar and teaching pickers offer inline creation when authorized. Closing the nested dialog returns to the original draft and refreshes choices. Temporary passwords appear once and are never stored in preferences. Contact the office when a prerequisite requires another role. Admissions applicants can retry the public catalog or track an existing application.

Directory filters are saved explicitly and restored per browser, user, role and resource. Clearing filters removes the saved directory filters. Shared list controls save and apply sort and filter choices on demand. Free-text searches are excluded. Column visibility is local. The first data column remains visible.

Use the selection checkboxes for bulk CSV or Excel-compatible SpreadsheetML XML export. Exports cover selected rows or the current filtered page and visible plain-text columns only. Controls and rich cells are excluded. Directory exports require read and update permissions. Shared list exports require report permission. These controls use records already authorized by the API. Existing full-report endpoints retain their own permission checks. No bulk deletion or bulk account changes were added.

## Verification and rollback

Both ESLint runs passed. All 73 server tests and 32 client tests passed. The Vite production build succeeded with a chunk-size warning. Local Chrome checks covered all seven dashboard roles at nine widths, setup save and reload, nested program creation while preserving a course draft, saved department filters, column visibility, mobile table overflow and CSV download. The browser harness uses fixtures and blocks external traffic. Server integration tests use disposable MongoDB instances. No live transactions or production verification were performed.

Build the client with VITE_API_URL=/api and run node e2e/dashboard-local.mjs from client to repeat the browser checks. For a separately authorized release, update the API first. Roll back the client before the API to baseline 0d88ac8. The earlier version ignores the additional setup collection.