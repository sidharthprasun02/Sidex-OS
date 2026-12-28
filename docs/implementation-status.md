# Sidex OS university implementation

Feature branch codex/sidex-os-2, university baseline 70586ab. All changes pending review. No production approval.
Node 24.24.0. npm.cmd unavailable in this environment. Use installed lockfile dependencies for direct Node checks. No live tests.

| Capability | Evidence | Role | Dependency | Test | Gate and next step |
|---|---|---|---|---|---|
| Local colleges | server/seed/colleges.js | all | replica set | client/e2e/colleges.mjs passed on both ports | isolated restart and health passed, service worker rehearsal pending |
| Scoped authority | server/config/permissions.js | staff | tenant | teaching.test.js passed | six limited duties, extend workflow mandates |
| Permanent number | server/models/Academic.js | student | enrollment | roll change and browser passed | migration preview and repeat apply passed, institutional duplicate review pending |
| Finance intake | server/models/Registry.js | finance | approved admission | concurrent finance intake passed | walk-in and evidence policy pending |
| Weekly timetable | server/services/teaching.js | HOD | course | teaching.test.js | programme and cohort filters, next working date calendar passed, versioned publication pending |
| Attendance | server/services/teaching.js | faculty | register | teaching.test.js passed | cover and published eligibility review pending |
| Locked corrections | server/services/corrections.js and client/src/features/teaching/Corrections.jsx | Faculty, HOD, student | snapshot and row version | teaching.test.js | approval passed, add notifications |
| Issuance | server/routes/registry.js and client/src/features/registry/Requests.jsx | student, office | Certificate | teaching.test.js | configurable evidence, templates, fees |
| Transactions | server/services/registrar.js | all | MongoDB transactions | concurrent duplicate saves | counters only, profile before changing lock |
| Security and operations | server/config/tenant.js and server/backup | platform | verified hosts and keys | existing suite | drill restore and benchmark isolation |
| Timed delivery | server/services/notifications.js | staff | durable jobs | pending | retry and outage drills |
| Academic leadership | server/config/permissions.js | Dean, registrar, VC, Chancellor | approved mandates | teaching.test.js and local registrar browser passed | attendance reports only, institution apex designation and policy actions pending |
| Section transfers | server/services/transfers.js and client/src/features/registrar/Transfer.jsx | HOD | matching courses, capacity and history | two-college browser and API regression passed | future scheduling verified locally, exceptional review pending |
| Dedicated desks | server/services/campus.js | library, hostel, gate | workstation scope | visit and dated hold API tests | distinct workstation grants pending |
| C6 and compliance | server/routes/registry.js | admissions and quality | college policy | pending | validate reporting templates before activation |

## Local verification

Use Node 24.24.0 with npm and Chrome. From the repository root run the following in PowerShell or a shell. On Windows use npm.cmd if execution policy blocks npm.ps1.

    npm --prefix server ci
    npm --prefix client ci
    node demo.mjs

The first run needs package and MongoDB binary downloads unless already cached. No external account or production configuration is needed. Allow space for MongoDB, npm caches and the local replica. No minimum hardware or concurrency target has been verified. Use http://127.0.0.1:4176 and http://127.0.0.1:4177 on this device. Save temporary credentials privately when first printed. The first login changes the password for non-super-admin accounts. Use synthetic records only. Stop with Ctrl+C. Local replica files live under ~/.sidex-synthetic-v1 outside Git. Credentials are not reprinted on restart. The two portals use fixed loopback routing and tenant-specific cookies and database connections. Local database access is unauthenticated. Use a private development computer only.

For the disposable browser run, stop the demo before running the next command. Tests use fresh data and bypass service workers. The browser test advances only the temporary register fixture.

    node demo.mjs --test

Super Admin can assign a time-limited duty from Fees → Duties and intake. Create a first-semester plan before opening a section. A seeded accountant can use Fees → Finance enrolment to convert an offered applicant after confirming acceptance. The application ID is the retry key. A new card record defaults to 365 days. Confirm this policy before any pilot. Existing emails and roll numbers require manual review. Capacity checks cover this conversion path. The fee preview currently limits a section to 200 students.

Faculty can select Attendance → Course, set date and period and save. A first partial save starts the server clock. Unmarked rows stay untouched. HOD uses Master attendance for direct overrides. Faculty use Request correction on locked rows. HOD decisions and student status appear under Attendance corrections. No automated alerts yet. The legacy register key cannot reliably identify all dated substitute or cancelled lectures. Do not use for an official register until that mapping, historical enrolment and published eligibility review are verified.

The Documents screen accepts requests. Office reviews them under College records → Document requests. Issued records use the existing Certificates view and signed verification. An issuance note is visible to the student. Avoid sensitive content. Formal document content and authorisation still need institutional review.

## Evidence and release gates

- Initial server baseline passed 82 tests in 72.875 seconds. After finance and attendance, 84 passed in 67.508 seconds. After migration, timetable and document tests, 87 passed in 98.619 seconds. Timings include local setup and varying parallel work. No performance improvement inferred.
- Direct equivalents used because npm.cmd was unavailable. From server run node node_modules/eslint/bin/eslint.js . and node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand. From client run node node_modules/eslint/bin/eslint.js . and node --test tests/*.test.js. Set VITE_API_URL to /api and run node node_modules/vite/bin/vite.js build followed by node e2e/dashboard-local.mjs. The 35 client checks passed. Vite reported chunks over 500 kB. The initial student dashboard fixture timed out after requests were added. With the missing response supplied all seven roles and the platform portal passed.
- Persistent restart in a fresh temporary home passed twice. Both portals reported healthy and unknown API paths returned JSON. First run downloaded about 600 MB for the MongoDB binary. The single-member replica is for synthetic use only.
- The first two-college Chrome run passed on both ports. Browser automation uses real local APIs and generated accounts. The dashboard role suite separately uses mocks. Neither verifies hosted services.
- Expanded Chrome test initially timed out on a nested correction form. Moving the dialog to a portal fixed submission. Both campuses passed faculty lock, HOD approval, student totals and accountant conversion. API retest passed 87 tests in 94.053 seconds.
- Latest verification passed 88 tests across 9 server suites in 84.01 seconds. Client and server ESLint passed, as did 35 client tests. The expanded two-college browser test also checked the registrar report and downloaded an ICS file on both portals. A fresh synthetic startup uses the dist/synthetic subdirectory. Run the launcher again after a regular build.
- No migrations run on real records. server/services/erpMigration.js exports reviewNumbers() for dry run inside an existing tenant context. A controlled test used apply on a disposable database. Inspect duplicate IDs and verify backup restoration before any approved rollout. No production CLI is enabled. Keep issued numbers when reverting clients. Do not roll back to unlocked writers. Freeze writes and restore a verified snapshot in isolation if reconciliation fails.
- Existing Phase 36.3 payment changes are local. PAYMENT_PROVIDER defaults to disabled. RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET are unnecessary for this demo. Mocked contract checks only. No verified merchant, event ledger, independent settlement or live payment support.
- No staging, pilot or production approval. No real data, paid services, deployments or external messages. Next verify dated lecture binding, correction notifications, controlled section changes and wider authority scopes. Then complete teaching and exam workflows, library, finance and hostel before the remaining specialised modules.

## Forty student workflows

Each entry below is a release gap. Evidence paths identify the starting area. Existing screens alone do not establish completion.

| Capability | Evidence | Role | Dependency | Test | Gate and next step |
|---|---|---|---|---|---|
| Academic · Document requests | server/routes/registry.js | Student | Academic policy | local browser subset | Office policy and attachments |
| Academic · Attendance | server/routes/registry.js | Student | Academic policy | local browser subset | Dated lectures and eligibility review |
| Academic · ID card form | server/routes/registry.js | Student | Academic policy | full acceptance pending | Revocable printed credential |
| Academic · Semester registration | server/routes/registration.js | Student and office | Academic policy | API correction and approval | Electives pending |
| Academic · Timetable | server/routes/registry.js | Student | Academic policy | full acceptance pending | Effective version history and substitute mapping |
| Academic · Assignments | server/routes/registry.js | Student | Academic policy | full acceptance pending | Revision history and grading rubric |
| Academic · Degree application | server/routes/registry.js | Student | Academic policy | full acceptance pending | Unicode documents |
| Academic · Mentor questions | server/routes/registry.js | Student | Academic policy | full acceptance pending | Private threads |
| Academic · Value-added course content | server/routes/registry.js | Student | Academic policy | full acceptance pending | Programme scope |
| Academic · LMS videos | server/routes/registry.js | Student | Academic policy | full acceptance pending | Authorised media |
| Academic · Online LMS answers | server/routes/registry.js | Student | Academic policy | full acceptance pending | Submission receipt |
| Academic · PhD committee records | server/routes/registry.js | Student | Academic policy | full acceptance pending | Optional approval |
| Academic · Online classes | server/routes/registry.js | Student | Academic policy | full acceptance pending | Authorised links |
| Fee · Fee submission | server/routes/operations.js | Student | Fee policy | local browser subset | Simulated only for demo |
| Fee · Demand letters | server/routes/demands.js | Student and finance | Fee policy | Independent approval and staleness tests | Official template pending |
| Fee · Fee receipts | server/routes/operations.js | Student | Fee policy | full acceptance pending | Reprint reconciliation |
| Fee · Transaction verification | server/routes/operations.js | Student | Fee policy | full acceptance pending | Merchant acceptance required |
| Fee · Printing and scanning | server/routes/operations.js | Student | Fee policy | full acceptance pending | Price and fulfilment |
| Fee · Transaction history | server/routes/operations.js | Student | Fee policy | full acceptance pending | Settlement history |
| Library · Previous syllabus | server/routes/campus.js | Student | Library policy | full acceptance pending | Session index |
| Library · Past papers | server/routes/campus.js | Student | Library policy | full acceptance pending | Published archive |
| Library · Personal library account | server/routes/campus.js | Student | Library policy | full acceptance pending | Physical copy reconciliation |
| Exam · Main exam application | server/routes/exams.js | Student | Exam policy | full acceptance pending | Windows and eligibility |
| Exam · Main admit card | server/routes/exams.js | Student | Exam policy | full acceptance pending | Controlled reissue |
| Exam · Backlog admit card | server/routes/exams.js | Student | Exam policy | full acceptance pending | Eligibility and separate release |
| Exam · Backlog application | server/routes/exams.js | Student | Exam policy | full acceptance pending | Retake eligibility |
| Exam · Online exam | server/routes/exams.js | Student | Exam policy | full acceptance pending | Disabled pending policy |
| Exam · Room seating plan | server/routes/exams.js | Student | Exam policy | full acceptance pending | Student lookup |
| Exam · Exam questions and queries | server/routes/exams.js | Student | Exam policy | full acceptance pending | Private review |
| Placement · Resume | server/routes/careers.js | Student | Placement policy | full acceptance pending | Export approval |
| Placement · Placement scanner attendance | server/routes/careers.js | Student | Placement policy | full acceptance pending | Disabled pending acceptance |
| Clubs · Ranked membership | server/routes/institution.js | Student | Clubs policy | full acceptance pending | Capacity and preferences |
| Clubs · Achievements | server/routes/institution.js | Student | Clubs policy | full acceptance pending | Verified evidence |
| Residence · Hostel leave and outpass | server/routes/campus.js | Student | Residence policy | full acceptance pending | Warden and gate decisions |
| Support · Grievances | server/routes/support.js | Student | Support policy | full acceptance pending | Confidential case escalation |
| OPAC · New arrivals | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Catalog timestamps |
| OPAC · Simple search | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Bibliographic titles |
| OPAC · Boolean search | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Bounded operators |
| OPAC · Advanced search | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Index review |
| Care · Counselling | server/routes/support.js | Student | Care policy | full acceptance pending | Disabled pending restricted privacy design |

## Authority and workflow boundaries

| Login | Extra assignment | Enabled within scope | Explicit limit |
|---|---|---|---|
| Super admin | Existing provisioning role | Grant or revoke duties, set section capacity in Fees | Cannot self-assign or correct an expired register through the ordinary endpoint |
| Faculty | None | Assigned classes and own requests | No ordinary writes at or after deadline |
| Faculty | Acting HOD | Explicit reasoned override within assigned home department | No automatic extension of faculty window, direct course picker still restricted |
| HOD | Existing department | Master attendance, correction decisions | No other departments or self-approval |
| Faculty | Dean | Intervention metadata per assigned department | No student list or request notes in report |
| Office admin | Registrar | Institution intervention metadata | No amendment authority from report |
| Office admin | VC or Chancellor | Institution override count | No intervention rows in this report |
| Accountant | Finance enrolment | Convert an offered application within assigned department | No new grade access, no admission approval |
| Student | None | Own status, identity, calendar and requests | No staff correction notes |
| Parent and platform | None | Existing capabilities only | No new access |

Duties supplement existing roles. A reporting mandate alone does not remove an office administrator's existing privileges. Keep accounts separate where duties conflict. Review before extending mandates beyond local use. Demo accounts combine reporting assignments to exercise selection. The seven original login types remain unchanged.

## Endpoint and test index

- GET /api/university returns available duties and scoped intake data. POST under that path supports grant, revoke, capacity and enrol. GET mandates and POST oversight check current authority on the server.
- GET /api/attendance includes the clock. POST /api/attendance/override checks explicit role and reason. GET and POST /api/attendance/corrections track scoped requests. POST /api/attendance/decision stores the reason and updates attendance atomically on approval.
- GET /api/timetable supports program, batch, semester and section. The next working weekly slot uses India time and a 90-day search. Export is for that occurrence only. Verify ad hoc cancellations and cover separately.
- GET and POST /api/registry/requests plus PATCH /api/registry/requests/:id support requests and decisions. Issuance creates a linked certificate and revocation updates its existing verification result.
- New duty and request lists are bounded. Full pagination, fine-grained workflow permissions, notifications and institutional approval remain open. Do not infer completeness from these endpoints.

## Phase checkpoint

| Phase | Current result | Remaining gate |
|---|---|---|
| A | Synthetic two-college milestone verified on local Chrome. Loopback replica restart verified separately. | Repeat clean installation, expand fixtures, reset, adapter and health coverage |
| B | Partial. Expires and revokes six limited duties, captures register changes, counts transaction retries and preserves catalog lock. | More scopes, delegated role homes, notifications, read-only enforcement and quota, job and recovery drills |
| Core university | Partial. Permanent number and reviewed conversion of offered admission, active section, default ID validity and invoices, weekly filters and locked register with correction queue. | Walk-ins and verified evidence, card replacement, student history, dated schedule and eligibility review, assignments and exams, library and hostel operations |
| C1 | Certificate-backed document requests tested from submission through correction and revocation | Registration snapshots, configurable evidence, formal document templates and mentor support |
| C2–C6 | Existing capabilities retained. Test checkout verifies a local ledger effect. | Complete finance, examinations, teaching, library, campus and career workflows in order. Keep specialised services disabled pending approval |
| D | Existing and added local tests passed as recorded above | Full role and tenant matrix with live local backends, representative load and restart tests |
| E | Draft runbook and release checklist present | Approved restore drill, privacy, staged reconciliation and pilot acceptance |

Key files changed include demo.mjs, server/seed/colleges.js, server/config/permissions.js, server/models/{Academic,Duty,Registry,Teaching}.js, server/routes/{university,registry,teaching}.js, server/services/{erpMigration,teaching,registerClock,corrections,registrar,performance,audit}.js, client/src/features/{desk,teaching,operations,registry}, client/src/pages/Workspace.jsx, server/tests/teaching.test.js and client/e2e/colleges.mjs. Earlier sandbox integration files remain local and disabled by default. No remote operations performed.

## Section transfer checkpoint

The university baseline was pushed to the GitHub feature branch at 70586ab. No production deployment or database change was requested.

HOD → Enrollment → Transfer section opens a same-day impact preview. For a fresh synthetic demo select MOVE001 and destination Y. Check available seats, matching course codes and credits, timetable slot count, assignments, past attendance, marks and exams. Add a reason and confirm. POST /api/university/transfer rechecks the preview inside the existing catalogue transaction, updates the active section, appends history with actor, reason, date and mapping, and writes the audit record. Earlier attendance reads, writes, fills and correction requests consult the saved register roster or section interval. The original ERP number remains unchanged.

Only same-programme moves effective today before registers start are supported. Current intake configuration is limited to first semester. Existing marks, exams or assignments block a transfer for manual review. An office correction is still possible on an unstarted record without a configured destination intake. Historical start dates before the first recorded transfer are unknown. A fallback interval preserves legacy membership, and does not establish admission date. Scheduled and retroactive moves, elective exceptions, registrar review routing and notifications remain open. No automatic data migration is required. Before rolling back, freeze enrollment and attendance writes and preserve sectionSince and sectionHistory. Earlier readers would not honour those intervals.

Commands follow the local verification section. Client unit tests passed 35/35, client lint and Vite build passed with the existing chunk warning. Both fresh colleges passed the HOD preview and confirmation browser flow. The initial full API run passed 88/89 and exposed a regression in office corrections. The new guard was narrowed and a negative test added for bypassing a completed transfer.

Final rerun passed 89/89 server tests in nine suites (71.158 seconds), including last-seat contention, stale confirmation, historical roster and office correction checks. Server lint passed. Local synthetic evaluation only.

## Scheduled transfer checkpoint after fe1ba66

This supersedes the same-day limit above. Local changes only. No hosted service or real record is required.

| Capability | Evidence | Role | Dependency | Test | Gate and next step |
|---|---|---|---|---|---|
| Preview and reserve | server/services/transfers.js, server/models/SectionMove.js, client/src/features/registrar/Transfer.jsx | Department HOD | Configured intake, matching courses | teaching.test.js and colleges.mjs | First semester capacity setup only |
| Capacity coordination | server/services/registrar.js, server/services/administration.js, server/routes/university.js | Office, finance, HOD | Existing catalogue transaction | Final seat and duplicate tests | Load-test large imports |
| Effective dates | server/routes/auth.js, server/services/transfers.js | Authorised HOD, activated by authenticated traffic | Writable tenant and IST date | Controlled date and two competing activations | Measure backlog on restart |
| Transfer visibility | server/services/inbox.js, client/src/features/inbox/Inbox.jsx, client/src/pages/Workspace.jsx and client/src/features/teaching/Timetable.jsx | Student, relevant teaching staff and HOD | Tenant-scoped roster | Inbox and course access checks | Portal only, no off-site messages |

Use node demo.mjs on a fresh synthetic fixture. Sign in as HOD, open Enrollment, find MOVE001, preview a move to Y for next week and confirm. Cancellation requires a reason. POST /api/university/transfer takes the same preview and confirmation fields as before. POST /api/university/cancel-transfer accepts move and reason. A reserved seat counts immediately. A student keeps the current timetable until activation. The existing weekly calendar link is suppressed for classes at or beyond the planned change.

The first authenticated portal request on or after the effective date processes pending moves before routing, including missed days after downtime. No always-on worker or midnight guarantee. Revalidation failure blocks the move and releases its reservation. The HOD must review and resubmit. No requests are sent to external services. Pending moves block promotion and conflicting enrollment changes. Earlier register snapshots are retained. The in-app inbox shows current transfer status for recent changes and omits private reasons.

Create and verify the erp_section_moves indexes, including the unique scheduled enrollment constraint, before any approved rollout. No backfill for prior moves. Freeze writes and reconcile open reservations before rollback. Older code cannot reserve seats. Keep the collection, audit and enrollment history in the backup. Registrar exceptions, advance timetable generation, dated cover and production capacity tests remain pending.

Final local checks passed 90/90 server tests in nine suites (114.493 seconds), 35/35 client tests, both linters and Vite build (17.82 seconds, chunk warning above 500 kB). First Chrome attempt timed out during password change at 8 seconds. With a 20-second wait both temporary colleges passed scheduled transfer, cancellation and immediate replacement. The final timetable banner and export cutoff were built after this browser run. No production approval.

## Advanced timetable generation after scheduled transfers (f8b890d)

HODs and Super Admins can open Support → Timetable builder, set teaching days, non-overlapping time periods, daily faculty limits, target periods per course, room seats and closed days. Save or reload one private template per user and department. Preview first, resolve any unplaced classes, then publish. Existing slots stay fixed. Saving settings does not publish a schedule.

- GET and POST /api/support/plan/template read and save scoped settings. Send version null for a new template and the last returned version for edits. Reload after a conflict. Writes use the existing mutation and audit pipeline.
- POST /api/support/plan previews or confirms a digest. The planner rechecks the proposal before inserting slots. It counts current enrollment and incoming reservations, checks teacher, cover, cohort and room collisions, applies weekly teaching minutes and prefers a smaller suitable room and lighter days.
- The search is greedy and bounded to 100 courses with a three-second loop guard. An incomplete preview may have a feasible alternative. Room data is entered manually. Legacy requests with room names alone have no capacity limit. Existing slots are not retroactively validated.

Before rollout, verify the PlannerTemplate owner/department unique index in each tenant, review room data and workload limits and test realistic volumes in staging. No backfill or paid service required. Rollback can keep templates dormant. Published slots remain regular timetable records and require separate review before reversal. Dated substitute workflows, equipment constraints, timetable version rollback and registrar exceptions remain open. No production data or deployment involved.

Verification passed locally. Both linters, 93 server tests across 10 suites, 35 client tests and Chrome on synthetic colleges 4176 and 4177 passed. Browser checks cover saving, reloading normalized room settings and reaching a publishable preview. API tests cover publish and conflict rejection. Vite built in 15.20 seconds with a chunk-size warning above 500 kB. Ready for staging review.

## Dated substitute registers and generated timetable reversals

| Workflow | Changed paths | Scope and local setup |
| --- | --- | --- |
| Substitute attendance | server/models/Lecture.js, server/routes/lectures.js, server/services/{lectures,teaching,registerClock,performance,corrections}.js, client/src/features/{desk/Lectures,teaching/Register,teaching/Timetable}.jsx | In Desk → Weekly lecture register, assign a department teacher by email and specify period 1–16. After the class starts in IST, that instructor can open Attendance from the lecture row. The next occurrence shows the substitute on the timetable. |
| Generated publications | server/models/{Academic,Support}.js, server/services/{planner,releases,audit}.js, server/routes/support.js, client/src/features/support/Support.jsx | Publish a complete preview in Support → Timetable builder. Release history shows the generated batch. HODs see department releases and Super Admins see all. Expand the periods and submit a reason for reversal. |
| Registrar decision | GET and POST /api/support/releases | Give a different office admin an active registrar duty in the synthetic institution. Open Support → Registrar review. Inspect the period list and reason. Reject with a reason or confirm removal and approve. Decisions recheck the duty inside the audited transaction. |

Previously a substitute could record the lecture topic only. The new binding grants access to the dated register, including bulk fill and correction requests, without granting marks access. Approved leave and an instructor mismatch block faculty access. Existing clocks and attendance prevent reassignment. The 24-hour clock still starts at first save. Legacy assignments without a period grant no extra access. Assign the correct period before the lecture ends. The number is supplied by the assigning officer, not inferred from time.

Previously planner publication only inserted slots. A new publication now saves its period snapshot in the same transaction. Approval adds a reversal record and removes only unchanged slots from that publication. Missing or edited slots, recorded lectures and active cover block the whole reversal. Rejection is final for that batch. Student records and manual slots are retained. This is limited to generated publications going forward. Full manual timetable versioning, future release dates, targeted alerts, cross-department transfer exceptions and broader registrar workflows remain pending.

Use node demo.mjs --test with temporary databases. No new dependencies, external messages, paid services or configuration. Before rollout, back up each tenant, verify the erp_lectures partial unique course/date/period index and erp_release department/date index, and rehearse review under realistic load. No automatic legacy mapping. To roll back, freeze timetable and attendance writes, reconcile all assigned substitutes and pending reviews and preserve releases and audit records. Earlier code ignores period bindings. Reverting code alone does not restore reversed slots. No production approval.

Local verification after the prior 93-test checkpoint. Server and client ESLint passed. From server, node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed 94/94 in 10 suites (119.39 seconds). From client, node --test tests/*.test.js passed 35/35. The initial expired-clock fixture attempted to edit an immutable deadline and affected a following assertion. The corrected disposable fixture sets the deadline directly. A Chrome run exposed the missing query allowance in server/app.js. After correction, node demo.mjs --test passed on both synthetic colleges (4176 and 4177), including publish, request and registrar approval. Substitute marking and stale reversal rejection were checked through the API. Standard Vite build passed in 15.32 seconds with a chunk warning above 500 kB. Ready for staging review only.

## Programme placements, scheduled publication and timetable notices

| Change | Implementation | Verification and boundaries |
| --- | --- | --- |
| Registrar placement review | server/services/placement.js, server/routes/university.js, server/models/Academic.js and SectionMove.js, client/src/features/registrar/Transfer.jsx and support/Support.jsx | A source HOD can preview an initial placement into another department by destination programme code and section. A separate admin holding the registrar duty reviews it in Student support → Programme transfers. Preview and approval must be on the same IST date. Expired requests must be rejected and resubmitted. |
| Effective dates | server/services/planner.js, releases.js, transfers.js, server/models/Support.js and routes/support.js | Choose Publish on in Timetable builder. Preview, schedule and inspect Release history. Cancel with a reason before activation. The first eligible signed-in activity processes up to ten due jobs after transfers. Each rechecks authority, constraints and preview digest. A stale job becomes Blocked. No midnight service or room reservation. |
| Manual history and inbox | server/services/teaching.js and inbox.js, server/routes/inbox.js, client/src/features/inbox/Inbox.jsx | New manual additions, before/after edits and removals are recorded in the timetable transaction. Current students, teachers and department heads receive in-app notices scoped to accessible courses for up to 30 recent releases within 30 days. No external messages. Manual history is for inspection, with no automatic reversal. |

POST /api/university/transfer accepts optional programCode. GET and POST /api/university/placements list pending cases and record reasoned decisions. Destination intake, matching course codes and credits, batch, term, academic records, pending moves, capacity and authority are checked again before approval. Review does not reserve capacity. The transaction preserves the student account, permanent ERP number, roll and prior programme interval. Fees do not move automatically. Review invoices separately. Transfers with previous moves, teaching records, term assignment or assessments, retroactive changes and later semesters need a separate migration workflow. Pending review blocks conflicting enrolment edits and promotions.

POST /api/support/plan accepts optional effective. POST /api/support/releases accepts cancel for scheduled jobs. Before rollout verify erp_release indexes on status/effective and entries.course/createdAt per tenant. Check the existing section move indexes. Back up before deployment. No historic events are fabricated. On rollback stop new requests, resolve open reviews and scheduled jobs, reconcile changed user departments against enrollment and preserve release and audit records. Older code does not enforce these protections. No new environment variables, dependencies or paid worker. Production remains unapproved.

Verification from the 94-test baseline. Both ESLint runs passed. Server node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed 95/95 across 10 suites in 96.757 seconds after isolating the reviewer fixture from a previous registrar grant. Client node --test tests/*.test.js passed 35/35. Root node demo.mjs --test passed on disposable colleges 4176 and 4177 including scheduling, cancellation, publication and reversal. Placement approval and activation were tested via API and service tests. Standard client Vite build passed in 12.40 seconds with a 588.47 kB chunk warning. Staging review only.

## Semester-boundary transfers, teaching exceptions, draft approval and attendance follow-up

| Workflow | Implementation and use | Limits |
| --- | --- | --- |
| Later programme transfer | server/services/placement.js and client/src/features/registrar/Transfer.jsx. After promotion, use the same HOD preview and registrar decision as initial placement. The latest promotion must match the current term and semester. History is appended. Existing grades and attendance remain attached to the original programme. | No current-semester registers, assessments, completed lectures or previous moves in that semester. Withheld, incomplete and unrelated marks block approval. No automatic fee changes, credit conversion or retroactive relocation. |
| Calendar exceptions | server/config/rules.js, server/routes/customization.js and client/src/pages/InstitutionSettings.jsx. Publish extra teaching dates in the versioned rules alongside holidays. A date cannot belong to both. | A date opens the working-day check. It does not create periods or copy another day's timetable. |
| Draft decisions | server/models/Support.js, server/services/planner.js, releases.js and inbox.js, server/routes/support.js, client/src/features/support/Support.jsx. Preview a complete timetable, save a draft, then submit it with a reason in Release history. A different admin holding the registrar duty can approve or reject. Review revalidates the proposal. Future releases also reload calendar policy when due. | The requirePlanReview policy defaults to false for compatibility. It covers new generated plans. Manual slots and previously scheduled jobs remain separate. Drafts are snapshots. Regenerate to change periods. No student inbox notification until publication. |
| Intervention tracking | server/models/Academic.js and Support.js, server/services/support.js, server/routes/support.js and the Support attendance table. Expand a low-attendance row, record a structured action and next review date, filter overdue cases and compare attendance to baseline. POST /api/support/follow-up appends a scoped revision and audit entry. | No free-text counselling records or outgoing messages. Recovered students leave the low-attendance list. History stays in storage. Test realistic report volumes before rollout. |

No new environment values, packages or paid worker. Before rollout verify the unique erp_followup course/student/revision index per tenant, rehearse calendar and approval changes on a restored staging copy and verify destination academic and fee policy. To revert, freeze writes, settle pending drafts and scheduled jobs, restore compatible rule settings and preserve follow-up history and enrolment intervals. Reverting code does not undo approved transfers. No production approval.

Verification from 95 server tests. Both ESLint checks passed. Initial failures exposed an incorrect MongoDB aggregation reference and a missing version in the synthetic login fixture. After correction, server node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed 96/96 in 10 suites (107.337 seconds). Client node --test tests/*.test.js passed 35/35. Root node demo.mjs --test passed on local synthetic colleges 4176 and 4177, including draft submission and independent approval. Calendar, intervention and prior-record visibility checks ran through the API. Vite built in 11.83 seconds with a chunk warning over 500 kB. Staging review only.

## University workflows after f5a1914

Review branch only. Use disposable synthetic colleges. No external services, environment changes or live data required. Each row describes an independently testable increment. Server writes use the existing transaction and audit infrastructure.

| Area | Workflow and evidence | Remaining acceptance |
| --- | --- | --- |
| Exams | In Exams set the paper application dates and optional invoice clearance. Students apply for regular or supplementary papers. Review each candidate before allocating seats. Recheck eligibility through GET /api/exams/:id/card. See server/services/exams.js and client/src/features/exams. | Legacy no-window schedules keep automatic eligibility. Confirm exemption rules and clearance scope. Photo, signed verification and revocation of downloaded copies remain open. |
| Results | Select up to 40 matching papers for publication or performance summary. Test stale versions and verify withheld scores stay out of CSV statistics. See server/routes/exams.js. | Reconcile a complete institutional award run and grade rules before release. |
| Library | Use a fresh student Library code at the office station for each entry or exit. Test replay, correction and inside counts. Search the catalogue by field, phrase, any or all terms and arrival date. Close an overdue loan and post the returned loan fine once to Fees. See server/routes/facilities.js and server/services/campus.js. | No hardware integration or turnstile control. Confirm station access, branch policy, retention and fine tariff. Backfill bibliographic metadata separately. |
| Hostel | At the room board choose a numbered unit and dates. A temporary hold lasts 15 minutes. Confirm and check in to create an allocation or block the unit for maintenance. The end date is exclusive. The catalogue reflects today's holds while allocation reports track occupied beds. | Test warden privileges, cancellations and turnover policy. Check old pending requests before check-in. |
| Learning | Assigned faculty create individual questions or paste CSV in Course library. A separate reviewer approves or returns work. Only approved practice prompts reach student clients. See server/routes/learning.js and client/src/features/operations/Questions.jsx. | No automatic examination generation or formal paper export. Check diagram permissions before linking external material. |
| Finance | Students request an invoice demand letter. Finance prepares it and an independent approver reviews it. Recheck the current edition before PDF generation. A payment invalidates the snapshot. For cheques, record a pending reference and clear or bounce separately. Only successful clearance counts as payment. See server/routes/demands.js and operations.js. | Manual bank evidence only. No bank API, electronic signature or revocation of saved PDFs. Validate templates, bank reconciliation and reversal controls. |
| Registration | In Documents confirm address and current course selection. Review term, amount due and pending moves. Office can return for correction or approve after revalidation. See server/routes/registration.js and client/src/features/registry/Registration.jsx. | All current courses are required. Elective selection and capacity allocation remain open. Confirm policy for students with no explicit term. |

Before staging, verify tenant indexes for bookings, open visits, bank items, demand editions, cheque references and registrations. Rehearse with a restored isolated copy. Review access and audit events per institution. For rollback freeze writes, reconcile new invoices, pending cheques, seat decisions, bookings and registrations, retain history and restore compatible readers before reopening. Older code cannot enforce these new constraints. A Git revert alone is insufficient.

Verification on synthetic data only. The first full run exposed a revoked test session and a subsequent fixture missed the hidden credential version. After fixing the fixture, Jest passed 103/103 tests across 10 suites in 101.702 seconds. Node client tests passed 35/35. Both ESLint runs passed. The two-college browser suite passed on 4176 and 4177 including the new demand request. Other new workflows received API coverage, not full browser acceptance. Vite built in 13.14 seconds with a 599.97 kB main chunk warning. Review only. No production approval.
