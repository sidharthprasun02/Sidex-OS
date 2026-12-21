# Sidex OS 2.0 · Phase 31 progress

Baseline 009c591. Development only. The earlier release numbering remains in Git history.

## Implemented

- server/services/overview.js adds scoped dashboard metrics and admin-only cohort totals to GET /api/dashboard. An active student without an enrollment is counted using a lookup by student ID. The enrollment model is unique by student. Program counts cover all records because programs lack an active flag. Service requests represent pending campus allocations only.
- Student attendance uses current courses and excludes excused classes. CGPA uses the existing released transcript for the current program. Upcoming exams count scheduled candidate entries from today. Accountant request counts include only pending invoice requests.
- client/src/components/layout contains permission-filtered groups, pinned and recent module paths, folding preferences, breadcrumbs and an account menu. Theme preference is browser-wide. Saved paths and selected metrics are account-specific. No tokens or academic data are saved in preferences.
- client/src/pages/HomePanels.jsx and home.js support configurable figures, separate sign-in information and enrollment breakdowns by session, program, department, batch and semester. Filters affect this breakdown only. Theme tokens live in client/src/tokens.css. Login branding is in AccountForm.jsx.

## Validation

Both ESLint runs passed. 31 Node client tests and 72 Jest backend tests passed with temporary databases. Production build succeeded with a chunk size warning. Run the local browser checks from client after building with VITE_API_URL=/api using node e2e/dashboard-local.mjs. Chrome and playwright-core are required. The harness blocks external traffic and substitutes API fixtures. Seven roles passed the profile menu, favourite persistence, dark mode and overflow checks at 320, 360, 390, 430, 768, 1024, 1366, 1440 and 1920 px. These checks do not establish full accessibility or populated data coverage.

## Remaining

Institution identity and global session scope, department comparisons, date-range drilldowns, unified approvals, events and health integrations, richer faculty and HOD work queues, parent meeting data and a complete component accessibility review remain open. No automated backup status is inferred. Later phases have not passed their entry gate.

## Release

No schema migration, new environment variables or external credentials. Deploy API before client only after separate authorization. Roll back the client and then the additive API changes to 009c591. Browser preference keys prefixed sidex. can be cleared separately.
