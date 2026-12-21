# Sidex OS 2.0 · Phase 31 progress

Baseline 009c591. Development only. The earlier release numbering remains in Git history.

## Implemented

- server/services/overview.js adds scoped dashboard metrics and admin-only cohort totals to GET /api/dashboard. An active student without an enrollment is counted using a lookup by student ID. The enrollment model is unique by student. Program counts cover all records because programs lack an active flag. Service requests represent pending campus allocations only.
- Student attendance uses current courses and excludes excused classes. CGPA uses the existing released transcript for the current program. Upcoming exams count scheduled candidate entries from today. Accountant request counts include only pending invoice requests.
- client/src/components/layout contains permission-filtered groups, pinned and recent module paths, folding preferences, breadcrumbs and an account menu. Theme preference is browser-wide. Saved paths and selected metrics are account-specific. The browser stores the selected session name per user and role. It does not store tokens or student records in these preferences.
- client/src/pages/HomePanels.jsx and home.js support configurable figures, separate sign-in information and enrollment breakdowns by session, program, department, batch and semester. Session and cohort controls also narrow attendance comparisons. Theme tokens live in client/src/tokens.css. Login branding is in AccountForm.jsx.

## Dashboard data and configuration

- GET /api/dashboard/comparison is available to administrators and department heads. The API restricts HOD queries to their department. Optional session name, department code, program code, semester, batch, from and to parameters select the reporting period and courses. Dates are inclusive calendar dates in India. The default is the selected session or the latest 30 days. The comparison uses the immediately preceding interval of equal length, which may cross session boundaries. Percentages weight individual present and absent entries. Missing records never count as zero attendance.
- The header session selector appears inside Academic overview on smaller screens. It changes the current enrollment breakdown and attendance comparisons. Enrollment has one current record per student. This view cannot reconstruct historical rosters. Institution totals, account counts, today’s schedule and finance keep their own time windows.
- Daily net collections and attendance compare against yesterday when data allows. The other creation indicators count current records created in the last 30 days. Pending approvals combine admissions awaiting review, pending allocations, leave, fee requests and reversals. Open a review link to use the existing permissions and workflow. No historical change is estimated for queues without snapshots.
- Faculty and HOD workloads use the weekly lecture register. Pending marks count current course and student pairs without both marks. Attendance shortage uses recorded subject attendance. Courses without a register today count distinct scheduled courses without any entry, including later classes. A single entry does not prove that all periods were taken. Student results show up to four released marks in descending semester order.
- Parent meetings are optional dates on parent notices. Create a general notice for the parent role and set the meeting date on or before expiry. The linked family view shows up to five upcoming audience notices. Use this for group announcements only. No private appointment data belongs in a group notice.
- Set VITE_INSTITUTION_NAME and optionally VITE_INSTITUTION_LOGO to a same-origin public asset path before building. The app retains its Sidex identity by default. Each build uses a single institution. System health reports database connectivity and alert configuration. BACKUP_VERIFIED_AT is an optional server setting for the UTC timestamp of an independently verified restore. Omission displays Unknown. Neither backup execution nor mail delivery is inferred.

## Validation

Both ESLint runs passed. 31 Node client tests and 72 Jest backend tests passed with temporary databases. Production build succeeded with a chunk size warning. Run the local browser checks from client after building with VITE_API_URL=/api using node e2e/dashboard-local.mjs. Chrome and playwright-core are required. The harness blocks external traffic and substitutes API fixtures. Seven roles passed the profile menu, favourite persistence, dark mode and overflow checks at 320, 360, 390, 430, 768, 1024, 1366, 1440 and 1920 px. These checks do not establish full accessibility or populated data coverage.

The browser run also exercised keyboard widget selection, restoring defaults and academic session requests with local institution branding. The integration suite checks role restrictions, previous-period counts, pending marks and linked-family meeting visibility. No production credentials, live delivery or external services are required.

## Release

The optional meetingDate field needs no data migration. Deploy the API before the client only after separate authorization. Roll back the client and then the additive API changes to 009c591. Browser preference keys prefixed sidex. can be cleared separately. The scope of this change ends at Phase 31.
