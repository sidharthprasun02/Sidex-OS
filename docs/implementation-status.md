# Sidex OS university implementation

Feature branch codex/sidex-os-2, university baseline 70586ab. All changes pending review. No production approval.
Node 24.24.0. npm.cmd unavailable in this environment. Use installed lockfile dependencies for direct Node checks. No live tests.

| Capability | Evidence | Role | Dependency | Test | Gate and next step |
|---|---|---|---|---|---|
| Local colleges | server/seed/colleges.js | all | replica set | client/e2e/colleges.mjs passed on both ports | isolated restart, health and mobile worker cache checks passed, installed-device rehearsal pending |
| Scoped authority | server/config/permissions.js | staff | tenant | teaching.test.js passed | explicit duty grants, registrar review and apex designation, broader mandates pending |
| Permanent number | server/models/Academic.js | student | enrollment | roll change and browser passed | migration preview and repeat apply passed, institutional duplicate review pending |
| Finance intake | server/models/Registry.js | finance | approved admission | concurrent finance intake passed | walk-in intake and independent review implemented, evidence policy pending |
| Weekly timetable | server/services/teaching.js | HOD | course | teaching.test.js | filters, draft approvals, publication and historical schedule tested locally, missing legacy data remains |
| Attendance | server/services/teaching.js | faculty | register | teaching.test.js passed | linked period reminders, substitute binding and review deadlines tested, verify eligibility rules |
| Locked corrections | server/services/corrections.js and client/src/features/teaching/Corrections.jsx | Faculty, HOD, student | snapshot and row version | teaching.test.js | approval and scoped inbox notifications passed |
| Issuance | server/routes/registry.js and client/src/features/registry/Requests.jsx | student, office | Certificate | teaching.test.js | configurable evidence, templates, fees |
| Transactions | server/services/registrar.js | all | MongoDB transactions | concurrent duplicate saves | serialized catalogue writes and batched initial registers, rehearse failover |
| Security and operations | server/config/tenant.js and server/backup | platform | verified hosts and keys | existing suite | drill restore and benchmark isolation |
| Timed delivery | server/services/notifications.js | staff | durable subscription checkpoints | see delivery checkpoint below | provider rehearsal and quota verification |
| Academic leadership | server/config/permissions.js | Dean, registrar, VC, Chancellor | approved mandates | teaching.test.js and local registrar browser passed | scoped indicators, apex designation and independent duty withdrawals verified, broader policy actions pending |
| Section transfers | server/services/transfers.js and client/src/features/registrar/Transfer.jsx | HOD | matching courses, capacity and history | two-college browser and API regression passed | future scheduling verified locally, exceptional review pending |
| Dedicated desks | server/services/campus.js | library, hostel, gate | workstation scope | visit and dated hold API tests | distinct workstation grants pending |
| C6 and compliance | server/routes/registry.js | admissions and quality | college policy | internal ranking and outcome tests passed | verified-score ranking and internal outcome reports added, validate reporting templates before activation |

## Local verification

Use Node 24.24.0 with npm and Chrome. From the repository root run the following in PowerShell or a shell. On Windows use npm.cmd if execution policy blocks npm.ps1.

    npm --prefix server ci
    npm --prefix client ci
    node demo.mjs

The first run needs package and MongoDB binary downloads unless already cached. No external account or production configuration is needed. Allow space for MongoDB, npm caches and the local replica. See the local benchmark below for measured burst timings. No production capacity has been established. Use http://127.0.0.1:4176 and http://127.0.0.1:4177 on this device. Save temporary credentials privately when first printed. The first login changes the password for non-super-admin accounts. Use synthetic records only. Stop with Ctrl+C. Local replica files live under ~/.sidex-synthetic-v1 outside Git. Credentials are not reprinted on restart. The two portals use fixed loopback routing and tenant-specific cookies and database connections. Local database access is unauthenticated. Use a private development computer only.

For the disposable browser run, stop the demo before running the next command. Tests use fresh data and bypass service workers. The browser test advances only the temporary register fixture.

    node demo.mjs --test

Super Admin can assign a time-limited duty from Fees → Duties and intake. Create a first-semester plan before opening a section. A seeded accountant can use Fees → Finance enrolment to convert an offered applicant after confirming acceptance. The application ID is the retry key. A new card record defaults to 365 days. Confirm this policy before any pilot. Existing emails and roll numbers require manual review. Capacity checks cover this conversion path. The fee preview currently limits a section to 200 students.

Faculty can select Attendance → Course, set date and period and save. A first partial save starts the server clock. Unmarked rows stay untouched. HOD uses Master attendance for direct overrides. Faculty use Request correction on locked rows. HOD decisions and student status appear under Attendance corrections. HODs receive pending requests in the inbox. The student and requester receive the review outcome. The legacy register key cannot reliably identify all dated substitute or cancelled lectures. Do not use for an official register until that mapping, historical enrolment and published eligibility review are verified.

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
| Academic · ID card form | server/routes/registry.js | Student | Academic policy | full acceptance pending | Serial check and invalidation tested, institutional card approval pending |
| Academic · Semester registration | server/routes/registration.js | Student and office | Academic policy | API correction and approval | Optional seat reservation and linked rosters tested, manual scheduling |
| Academic · Timetable | server/routes/registry.js | Student | Academic policy | full acceptance pending | Effective version history and substitute mapping |
| Academic · Assignments | server/routes/registry.js | Student | Academic policy | full acceptance pending | Existing rubric and submission history covered by teaching tests |
| Academic · Degree application | server/routes/registry.js | Student | Academic policy | full acceptance pending | Unicode documents |
| Academic · Mentor questions | server/routes/registry.js | Student | Academic policy | full acceptance pending | Scoped faculty replies tested, mentor reassignment policy pending |
| Academic · Value-added course content | server/routes/registry.js | Student | Academic policy | full acceptance pending | Programme scope |
| Academic · LMS videos | server/routes/learning.js | Student | Academic policy | full acceptance pending | Video links only, no hosting |
| Academic · Online LMS answers | server/routes/learning.js | Student | Academic policy | full acceptance pending | Private completion receipt |
| Academic · PhD committee records | server/routes/registry.js | Student | Academic policy | full acceptance pending | Optional approval |
| Academic · Online classes | server/routes/learning.js | Student | Academic policy | full acceptance pending | Authorised links |
| Fee · Fee submission | server/routes/operations.js | Student | Fee policy | local browser subset | Simulated only for demo |
| Fee · Demand letters | server/routes/demands.js | Student and finance | Fee policy | Independent approval, staleness and browser request tests | Official template pending |
| Fee · Fee receipts | server/routes/operations.js | Student | Fee policy | full acceptance pending | Reprint reconciliation |
| Fee · Transaction verification | server/routes/operations.js | Student | Fee policy | full acceptance pending | Merchant acceptance required |
| Fee · Printing and scanning | server/routes/operations.js | Student | Fee policy | full acceptance pending | Price and fulfilment |
| Fee · Transaction history | server/routes/operations.js | Student | Fee policy | full acceptance pending | Settlement history |
| Library · Previous syllabus | server/routes/learning.js | Student | Library policy | full acceptance pending | Session-tagged course resources |
| Library · Past papers | server/routes/learning.js | Student | Library policy | full acceptance pending | Course-scoped links only |
| Library · Personal library account | server/routes/campus.js | Student | Library policy | full acceptance pending | Physical copy reconciliation |
| Exam · Main exam application | server/routes/exams.js | Student | Exam policy | full acceptance pending | Windows and eligibility |
| Exam · Main admit card | server/routes/exams.js | Student | Exam policy | full acceptance pending | Controlled reissue |
| Exam · Backlog admit card | server/routes/exams.js | Student | Exam policy | full acceptance pending | Eligibility and separate release |
| Exam · Backlog application | server/routes/exams.js | Student | Exam policy | full acceptance pending | Retake eligibility |
| Exam · Online exam | server/routes/exams.js | Student | Exam policy | full acceptance pending | Disabled pending policy |
| Exam · Room seating plan | server/routes/exams.js | Student | Exam policy | full acceptance pending | Student lookup |
| Exam · Exam questions and queries | server/routes/exams.js | Student | Exam policy | full acceptance pending | Private review |
| Placement · Resume | server/routes/careers.js | Student | Placement policy | full acceptance pending | Local printable preview. No employer upload |
| Placement · Placement scanner attendance | server/routes/careers.js | Student | Placement policy | full acceptance pending | Single-use interview code, physical scanner acceptance pending |
| Clubs · Ranked membership | server/routes/institution.js | Student | Clubs policy | full acceptance pending | Atomic ranked allocation by calendar year |
| Clubs · Achievements | server/routes/institution.js | Student | Clubs policy | full acceptance pending | Assigned coordinator checks HTTPS evidence |
| Residence · Hostel leave and outpass | server/routes/campus.js | Student | Residence policy | full acceptance pending | Independent warden and gate API tested, stakeholder acceptance pending |
| Support · Grievances | server/routes/support.js | Student | Support policy | full acceptance pending | Appeal duty isolation tested, retention policy pending |
| OPAC · New arrivals | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Catalog timestamps |
| OPAC · Simple search | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Bibliographic titles |
| OPAC · Boolean search | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Bounded operators |
| OPAC · Advanced search | server/routes/campus.js | Student | OPAC policy | full acceptance pending | Index review |
| Care · Counselling | server/routes/support.js | Student | Care policy | full acceptance pending | Separate appointment metadata only. Privacy and retention approval pending |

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

## Eight workstreams after 272ba27

All evidence below is local and synthetic. Run node demo.mjs from the root for manual review. Use a new synthetic profile for new permissions or sign in again. No new dependencies, production configuration or paid services. Changes are additive except for stricter checks. Existing registrations without electives and existing digital IDs remain usable.

| Phase | Delivered and where to try it | Verification and remaining work |
|---|---|---|
| 1 · Authority and identity | Super Admin → Fees → Duties and intake assigns expiring warden, gate or librarian duties to faculty and an appeals duty to office admins. Academic desk → Issue or revoke ID creates a new serial. Students load printable cards. An office reviewer checks the serial online. See server/routes/desk.js and client/src/features/desk/Printed.jsx. | Reissue invalidates older serials. Never use a static serial as an entry token. Existing cards require office reissue before printing. Confirm card design and staff mandates. No dedicated leadership suite or physical hardware test. |
| 2 · Academics | Documents → Semester registration. Office can offer optional seats by session, programme and semester. Submission reserves one across sections. Correction or rejection releases it. See server/routes/registration.js. Attendance accepts up to 60 rows and retains the server lock. | Test seat reservation and release. Compulsory course membership stays intact. No elective substitution in marks, attendance or timetable. Confirm conflict handling, historical schedule reconciliation and alerts. |
| 3 · Exams | Course library → Question bank → Build a question paper. Reviewers select regulation, difficulty, practice or restricted bank and total marks. The server chooses up to 50 distinct approved prompts from at most 500 candidates. Print or save the draft. See server/routes/learning.js. | Exact total, insufficient pool, restricted access and solution exclusion covered. No automatic official publication, balancing of outcomes or proctored online exams. Recheck diagram links before printing. |
| 4 · Finance | Fees → Compare payment statement accepts up to 100 reference and rupee amount pairs. The server compares posted net payments including approved reversals. Student requests → Receipt review uses a reference owned by the signed-in student. | Read only. Does not import bank credentials, prove settlement, account for processor charges or alter balances. Demo payments are labelled simulated. Merchant validation, reconciliation sign-off, official document templates and evidence storage remain. |
| 5 · Campus | Student requests → Hostel leave requires a covering active allocation. Warden approves or denies. Another gate operator logs departure and return. A gate-only operator sees dates and identity without private messages. Library requests for past papers and syllabuses go to active librarians. | Overlap, revocation, self-approval separation and duplicate movement checks. Duties cover one tenant, not individual buildings. Resolve stale requests and arrange backup gate coverage before revocation. No digital publication archive or transport telemetry. |
| 6 · Learning and support | Student requests → Attendance, Exam query, Mentoring or Placement advice starts a thread with the current course instructor. Answer, reply or close with a version check. Existing assignment revision history and rubrics remain available. | No forwarding of private history to replacement faculty. Student can close and reopen with the new instructor. Placement advice is distinct from an employer application. A student may appeal a resolved grievance through Student requests. Only active admin appeal officers other than the original resolving reviewer may see that thread. Existing office access to the original case is unchanged. Configure an independent officer in Duties and intake first. Counselling, resume approvals and specialised workflows remain gated. |
| 7 · Experience and reporting | Shell → Student requests includes scoped counts, filters, saved views, search, history and aggregate CSV for staff. See client/src/pages/Services.jsx and server/routes/services.js. Audit filters include services, questions and registration. | Browser check submits and reopens a request at both institutions. Service audit records omit the message. No institution-certified compliance templates or full accessibility audit. |
| 8 · Reliability | server/benchmark.mjs creates only a temporary local replica. Run node server/benchmark.mjs 10000 from root. Server register writes wait per tenant before opening a transaction. The existing cross-process lock remains authoritative. At 150 waiting or active saves additional requests receive 503. | See local performance evidence below. No cross-host guarantee. Production backup recovery, provider outage tests, privacy approval and a signed rollout are outstanding. |

Before any pilot inspect per-tenant unique sparse serial and elective indexes and request indexes. Require verified active users, authoritative programme/session codes, evidence for assignments and a restored staging copy. Freeze writes before rollback, reconcile held seats and residents outside, revoke outstanding printed cards, preserve service threads and audit history. Do not run old readers as if they enforce the new permissions. Restore a compatible snapshot in isolation first. No go for live records.

### Synthetic load evidence

AMD Ryzen 5 7520U, eight logical cores, 15 GiB reported RAM, Node 24.24.0. Supertest on one machine with disposable MongoDB and a pool of 50. Each stage adds records to the preceding fixture. One warm-up dashboard request followed by one burst per operation. Reads use different student sessions, writes use a single synthetic faculty session across different sections of 60. Checks HTTP status, fee title ownership and attendance counts. No external provider, production traffic or sustained soak. Database and index startup took 4352 ms before queueing and 3056 ms after. The first attempt rejected every 60-row register due to a 50-row cap. Both runs below use the corrected cap.

| Queue | Students | Operation | Concurrent | req/s | p50 ms | p95 ms | p99 ms | Errors | Retries | RSS MiB | Pool p95 ms | DB MiB | Rows written |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Before | 1000 | dashboard | 1 | 3.4 | 292 | 292 | 292 | 0 | 0 | 179 | 1 | 0.9 | – |
| Before | 1000 | dashboard | 10 | 10.7 | 924 | 934 | 934 | 0 | 0 | 201 | 24 | 0.9 | – |
| Before | 1000 | fees | 10 | 42.4 | 230 | 235 | 235 | 0 | 0 | 201 | 0 | 0.9 | – |
| Before | 1000 | marks/mine | 10 | 35.1 | 277 | 285 | 285 | 0 | 0 | 202 | 0 | 0.9 | – |
| Before | 1000 | attendance | 10 | 5.2 | 1311 | 1917 | 1917 | 0 | 71 | 237 | 1 | 1.1 | 600 |
| Before | 5000 | dashboard | 1 | 14.5 | 69 | 69 | 69 | 0 | 0 | 270 | 0 | 4.6 | – |
| Before | 5000 | dashboard | 50 | 21.9 | 2240 | 2274 | 2277 | 0 | 0 | 280 | 240 | 4.6 | – |
| Before | 5000 | fees | 50 | 71.7 | 676 | 695 | 696 | 0 | 0 | 286 | 49 | 4.6 | – |
| Before | 5000 | marks/mine | 50 | 51.9 | 922 | 959 | 961 | 0 | 0 | 292 | 0 | 4.6 | – |
| Before | 5000 | attendance | 50 | 8.2 | 3512 | 5693 | 6058 | 0 | 844 | 317 | 0 | 5.5 | 3000 |
| Before | 10000 | dashboard | 1 | 18.5 | 54 | 54 | 54 | 0 | 0 | 366 | 1 | 10 | – |
| Before | 10000 | dashboard | 100 | 24.3 | 4052 | 4102 | 4106 | 0 | 0 | 394 | 491 | 10 | – |
| Before | 10000 | fees | 100 | 87.5 | 1086 | 1131 | 1137 | 0 | 0 | 409 | 134 | 10 | – |
| Before | 10000 | marks/mine | 100 | 62.7 | 1533 | 1584 | 1591 | 0 | 0 | 416 | 55 | 10 | – |
| Before | 10000 | attendance | 100 | 6.7 | 9197 | 13894 | 14546 | 0 | 3200 | 416 | 53 | 11.7 | 6000 |
| After | 1000 | dashboard | 1 | 5.2 | 192 | 192 | 192 | 0 | 0 | 195 | 1 | 0.9 | – |
| After | 1000 | dashboard | 10 | 19 | 521 | 526 | 526 | 0 | 0 | 197 | 15 | 0.9 | – |
| After | 1000 | fees | 10 | 62 | 156 | 161 | 161 | 0 | 0 | 200 | 0 | 0.9 | – |
| After | 1000 | marks/mine | 10 | 42.8 | 227 | 233 | 233 | 0 | 0 | 211 | 1 | 0.9 | – |
| After | 1000 | attendance | 10 | 12.5 | 518 | 796 | 796 | 0 | 0 | 223 | 0 | 1.1 | 600 |
| After | 5000 | dashboard | 1 | 14.6 | 68 | 68 | 68 | 0 | 0 | 265 | 0 | 4.6 | – |
| After | 5000 | dashboard | 50 | 22.9 | 2152 | 2184 | 2186 | 0 | 0 | 269 | 215 | 4.6 | – |
| After | 5000 | fees | 50 | 91.1 | 528 | 542 | 548 | 0 | 0 | 271 | 40 | 4.6 | – |
| After | 5000 | marks/mine | 50 | 61.9 | 785 | 805 | 807 | 0 | 0 | 276 | 0 | 4.6 | – |
| After | 5000 | attendance | 50 | 13.7 | 2037 | 3514 | 3639 | 0 | 0 | 297 | 0 | 5.5 | 3000 |
| After | 10000 | dashboard | 1 | 17.2 | 58 | 58 | 58 | 0 | 0 | 346 | 0 | 10 | – |
| After | 10000 | dashboard | 100 | 22.4 | 4389 | 4451 | 4455 | 0 | 0 | 374 | 466 | 10 | – |
| After | 10000 | fees | 100 | 74.9 | 1279 | 1328 | 1332 | 0 | 0 | 388 | 169 | 10 | – |
| After | 10000 | marks/mine | 100 | 60.7 | 1553 | 1639 | 1643 | 0 | 0 | 397 | 62 | 10 | – |
| After | 10000 | attendance | 100 | 11.5 | 5216 | 8318 | 8590 | 0 | 0 | 401 | 133 | 11.7 | 6000 |

The queue removed local write retries in this sample. At 100 simultaneous saves the attendance p95 fell from 13.894 s to 8.318 s. This still exceeds the 1.5 s goal. Dashboard and ordinary read targets were missed at high concurrency. Stop before 250 users. Profile the student dashboard queries and transaction critical section, then repeat with representative histories, multi-tenant traffic and sustained loads. Background activity differed between runs. These values are observations, not capacity guarantees.

### API and verification notes

- GET /api/services returns scoped request history, counts and form options. POST /api/services creates a request. POST /api/services/:id/respond requires a permitted action and the latest version. Answers and appeals stay inside the ERP. Email and upload services are unnecessary. Original grievance content is not forwarded into appeals.
- GET /api/desk/print loads a current office-issued ID. POST /api/desk/printed checks a serial for authorised staff and records successful verification. Old serials fail after replacement. A screenshot is not live evidence.
- POST /api/registry/registration/elective publishes an offering. The existing semester request accepts an optional elective ID. Check capacity and names before publishing. There is no self-service rollback for incorrect offerings.
- POST /api/questions/paper assembles a reviewer-only draft. It does not persist an official exam paper. POST /api/fees/statement/compare returns an in-memory comparison for finance report holders without posting the input to the ledger.
- Local regression started from 103 server tests. Synthetic service accounts initially required password change, corrected in the fixture. A subsequent independent appeal test found a missing User import, corrected before rerun. The 60-row benchmark separately caught an attendance request limit. No live data was used.
- Commands from server are node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand and node node_modules/eslint/bin/eslint.js . From client run node --test tests/*.test.js and node node_modules/eslint/bin/eslint.js . For a local build set VITE_API_URL to /api and run node node_modules/vite/bin/vite.js build then node e2e/dashboard-local.mjs. From root run node demo.mjs --test with demo ports free. The seven role dashboards and platform passed with mocked APIs. This does not verify real accounts or integrations.
- Final regression passed 105/105 server tests across 10 suites in 143.718 seconds, 35/35 client tests and both ESLint checks. The synthetic build completed in 18.15 seconds with the chunk size warning over 500 kB. Both local colleges on ports 4176 and 4177 passed, including request creation and reload, unmatched statement entry and simulated checkout. Print layout and complete multi-role acceptance for the new features still need manual review.

## University workflow extension after 480c463

Local synthetic validation only. No new package, secret, cloud account or paid service. The checkpoints above describe earlier versions. This section supersedes their corresponding feature limitations.

| Workstream | Working path and local procedure | Scope and remaining acceptance |
|---|---|---|
| Leadership | In Attendance open Academic oversight with a live Dean, Registrar, VC or Chancellor mandate. server/routes/university.js and client/src/features/teaching/Oversight.jsx compute enrolment, programme, teaching, registration and exam counts and export a CSV. | All sessions. Deans see assigned departments. The institution-level executive report excludes individual overrides. These indicators do not grant policy authority or constitute official compliance reports. |
| Elective teaching | In semester registration choose Create teaching groups, enter faculty, intake year, sections and credits. server/routes/registration.js creates the offering and section courses in one transaction. Assign periods with the existing timetable. Approval links the enrolled student to the course for their recorded term. | Manual scheduling. Existing seat-only options are unchanged. Requires an explicit enrollment term. Historical closed rosters remain frozen. Course membership starts on approval. Promotion clears current elective membership, retaining recorded results. Programme transfers involving linked electives require separate equivalence review. Verify late joins, changes of term and the destination section before accepting real data. |
| Resources and quality | Course library allows HTTPS video, class, syllabus and past-paper resources with session search. A student can reopen a completed item to see its private receipt. In a new quiz enter a course outcome, PO, optional PSO and target. Faculty propose actions with evidence after an attempt. HOD or Super Admin returns or accepts. See server/routes/learning.js. | Quiz mean is based on submitted scores only. No official outcome weights, institutional roll-up or validated NAAC, NBA, AISHE or NIRF submission. No proctored exams or media storage. Check external resource permissions before publishing. |
| Placements | Careers includes a local printable résumé preview. For the scheduled interview date a student may generate a code. Review staff record Present with the code or Absent after the scheduled start. The report counts applications reaching each state once. See server/routes/careers.js and client/src/features/careers. | Print through the browser. No automatic upload. Do not infer attendance from an offer. Confirm physical scanner and attendance correction policy. |
| Hostel | Student requests → approved leave → one-time code. Gate staff use the matching record and scan with a keyboard reader or paste. server/services/passes.js enforces a two-minute lifetime, single use, student identity, purpose and record version. | Exit requires a code. Return permits manual physical verification to avoid blocking a returning resident. Codes are separate from class attendance, campus access and library visits. No guardian integration. Use matching clients and servers together. |
| Clubs | Institution → Clubs. Office sets the year, code, deadline, membership limit and faculty coordinator. Students rank up to three choices. First available seat is allocated transactionally. Withdrawal releases it. Students submit HTTPS evidence. Only the assigned coordinator verifies or returns. See server/routes/clubs.js. | One membership per calendar year, in submission order. Confirm policy and retention. No waitlist, content hosting or official certificates. |
| Counselling | Super Admin assigns an expiring counsellor duty to faculty. Student support → Appointments. Publish half-hour slots in India time. Only the assigned active counsellor and booked student see a booking. Cancellation closes a slot. See server/routes/appointments.js. | Appointment metadata and event history stay in the restricted collection. No session notes, general audit entry, parent feed or mail. One upcoming booking per student. Arrange handover before revocation. Institutional approval of confidentiality, retention and safeguarding is required before use. |
| Operations | server/tests/backup.test.js restores an encrypted synthetic archive into an empty isolated tenant, checks references, checks exclusion of sessions and rejects a nonempty destination. Dashboard requests reuse their own scoped course IDs for marks and notices. | Not a production recovery drill. Check actual backup availability, provider delivery, merchant reconciliation, peak traffic and tenant isolation before any pilot. |

New API paths under /api include GET and POST /support/appointments, GET /institution/clubs, POST /institution/clubs/{create,join,withdraw,submit,review}, POST /lessons/:id/action, POST /services/:id/pass and POST /careers/:id/{pass,attendance}. The existing oversight and lesson endpoints supply the new indicators and receipts.

Upgrade in an isolated restored tenant first. Verify the elective, club, membership, achievement, appointment and short-lived access pass indexes. Test users must sign in again to refresh client permissions. Rehearse reissue and expiry. No automatic conversion of prior electives. Stop writes before rollback. Reconcile open bookings and club allocations, preserve versions and history, and expire passes. Older clients cannot enforce these eligibility rules. Do not expose linked courses to an older API that treats them as compulsory. Restore compatible code and data together.

Initial verification passed 107 API tests after adding elective integration. Targeted tests verified the club seat race, appointment booking race, registration correction, private receipts and aggregate reporting. One later combined run had a multi-hour host clock discontinuity, an appointment timeout, a database startup timeout and a second browser session timeout. Rerun independently before relying on results.

### Independent reruns and release decision

All ten server suites passed (108 tests in 118.805 seconds). Both ESLint checks and 35 client tests passed. The synthetic Vite build took 15.92 seconds with the chunk warning over 500 kB. The updated node demo.mjs --test browser journeys passed on 4176 and 4177. They include local résumé preview, club and appointment navigation, and scoped registrar indicators. Concurrency and QR replay were exercised via API. No physical scanner or actual print run was used.

Use the same direct Node commands as the prior checkpoint. Run node server/benchmark.mjs 10000 separately from browser and integration tests. Same machine as above. Startup took 2972 ms. One burst per stage, with 60 rows per register and synthetic data only.

| Students | Operation | Concurrent | req/s | p50 ms | p95 ms | p99 ms | Errors | Retries | RSS MiB | Pool p95 ms | DB MiB | Rows written |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 | dashboard | 1 | 6 | 166 | 166 | 166 | 0 | 0 | 177 | 0 | 0.9 | – |
| 1000 | dashboard | 10 | 21 | 471 | 475 | 475 | 0 | 0 | 198 | 15 | 0.9 | – |
| 1000 | fees | 10 | 66.2 | 147 | 151 | 151 | 0 | 0 | 198 | 0 | 0.9 | – |
| 1000 | marks/mine | 10 | 53.2 | 183 | 187 | 187 | 0 | 0 | 199 | 0 | 0.9 | – |
| 1000 | attendance | 10 | 12.7 | 509 | 787 | 787 | 0 | 0 | 223 | 0 | 1.1 | 600 |
| 5000 | dashboard | 1 | 17.5 | 57 | 57 | 57 | 0 | 0 | 271 | 0 | 4.6 | – |
| 5000 | dashboard | 50 | 26.9 | 1830 | 1848 | 1855 | 0 | 0 | 273 | 209 | 4.6 | – |
| 5000 | fees | 50 | 93.5 | 518 | 528 | 533 | 0 | 0 | 274 | 40 | 4.6 | – |
| 5000 | marks/mine | 50 | 65.6 | 743 | 759 | 760 | 0 | 0 | 277 | 0 | 4.6 | – |
| 5000 | attendance | 50 | 13.9 | 2024 | 3423 | 3584 | 0 | 0 | 297 | 0 | 5.5 | 3000 |
| 10000 | dashboard | 1 | 21 | 48 | 48 | 48 | 0 | 0 | 347 | 0 | 10 | – |
| 10000 | dashboard | 100 | 24.1 | 4101 | 4149 | 4154 | 0 | 0 | 370 | 452 | 10 | – |
| 10000 | fees | 100 | 77 | 1233 | 1276 | 1294 | 0 | 0 | 384 | 144 | 10 | – |
| 10000 | marks/mine | 100 | 54.8 | 1729 | 1819 | 1823 | 0 | 0 | 397 | 71 | 10 | – |
| 10000 | attendance | 100 | 11 | 4918 | 8678 | 9002 | 0 | 0 | 403 | 48 | 11.7 | 6000 |

At 100 concurrent requests dashboard p95 changed from 4451 to 4149 ms. Register p95 changed from 8318 to 8678 ms. Timing varies between single bursts. The 50 and 100 concurrent stages exceed target latency. Do not raise concurrency until profiling and repeatability checks are complete.

Local demonstration only. No production or pilot approval. Remaining work includes high-concurrency response times, apex governance and exceptional actions, historical timetable and correction notifications, cohort transfer equivalence for linked electives, approved admissions and reporting policy, authorised file and live payment workflows, recovery on actual infrastructure, retention and accessibility sign-off. The master prompt lists proctored live exams and specialised commercial integrations as separate optional projects. No production writes, deployment, merchant activity, real email or new paid services.

## Performance, attendance alerts and academic authority

| Area | Implementation | Local verification | Release gate |
|---|---|---|---|
| Session and student reads | server/utils/coalesce.js, server/middleware/auth.js, server/services/studentReads.js, student.js, operations.js, overview.js and teaching.js | Batched lookups use the current tenant connection only. Concurrent results are separated by session, student, course scope and query. No completed response cache. | Verify Atlas query plans on representative histories, index size and sustained pressure. |
| New registers | server/services/firstRegisters.js, registerClock.js, registrar.js and server/models/Academic.js | Ordinary initial faculty saves can share one transaction for up to 32 classes. Separate rosters, versions, 24-hour clocks, edits and actor audits. Existing, special and substitute periods take the original route. | Check real roster distributions and multi-process contention. One database failure rolls back the entire group. |
| Inbox | server/services/inbox.js, server/routes/inbox.js and client/src/features/inbox/Inbox.jsx | Pending requests for the HOD and 30 days of decisions for the requesting teacher and affected student. No reason or decision text. Existing opt-in digest can flag unread updates. | No external delivery test. |
| Academic authority | server/models/Duty.js, server/routes/university.js, client/src/features/operations/Intake.jsx, client/src/features/teaching/Oversight.jsx and Withdrawals.jsx | Super Admin selects an active VC or Chancellor grant under Fees → Duties and intake. Revision check, append-only history and no automatic succession. Registrar requests withdrawal of a dean or acting HOD grant under Attendance → Academic oversight. A separate designated holder can reject or revoke. Both decisions preserve history. | Institutional policy review, larger queues, other intervention categories and delegated workflows remain. |
| Frontend | client/src/main.jsx and client/src/components/layout/Shell.jsx | Loading only requested routes reduced the observed entry script from 606,252 to 430,014 bytes in local production-mode build outputs (142.30 kB gzip after splitting). Charts remain separate. | Measure first visit on representative mobile networks and rehearse service worker upgrades. |

New API under /api/university uses POST apex, withdrawals, withdraw and resolve-withdrawal. The last three require active scoped mandates. No default designation, implicit access to student files or automatic delegation. Only the existing Super Admin can designate. The latest grant ceases to qualify on expiry or revocation. Active appointment and request lists are limited to 100.

### Local benchmark

Run node server/benchmark.mjs 10000 on an idle machine. AMD Ryzen 5 7520U, 8 logical processors, 15 GiB, Node 24.24.0. Disposable replica set, startup 2966 ms. Each step uses a single burst, one invoice and mark per student, 60 learners per class and one faculty session. Each student read checks identity or the expected academic result. Post-write checks cover roster membership, class/student pairs, clocks, change record counts and audit counts outside timed requests.

| Students | Operation | Concurrent | req/s | p50 ms | p95 ms | p99 ms | Errors | Retries | RSS MiB | Pool p95 ms | DB MiB | Rows written |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|1000|dashboard|1|3.7|271|271|271|0|0|177|1|0.9|–|
|1000|dashboard|10|38.4|254|260|260|0|0|178|1|0.9|–|
|1000|fees|10|98.8|93|101|101|0|0|180|0|0.9|–|
|1000|marks|10|73|130|136|136|0|0|183|0|0.9|–|
|1000|attendance|10|41.3|237|238|238|0|0|197|0|1.1|600|
|5000|dashboard|1|5.7|176|176|176|0|0|276|1|4.6|–|
|5000|dashboard|50|83.4|584|597|598|0|0|277|62|4.6|–|
|5000|fees|50|243.5|188|203|204|0|0|276|0|4.6|–|
|5000|marks|50|214|218|231|232|0|0|277|0|4.6|–|
|5000|attendance|50|86.9|427|569|570|0|0|278|0|5.5|3000|
|10000|dashboard|1|6.8|147|147|147|0|0|301|0|10|–|
|10000|dashboard|100|112.5|859|883|886|0|0|305|147|10|–|
|10000|fees|100|298|305|330|332|0|0|306|0|10|–|
|10000|marks|100|289.9|316|338|341|0|0|310|0|10|–|
|10000|attendance|100|104.6|680|900|948|0|0|320|0|11.7|6000|

Earlier optimized 100-way burst p95 was 903/322/378/919 ms in the same endpoint order. Both runs met the proposed burst targets. This is local evidence only. Larger concurrency, sustained traffic, multi-instance tests, multi-year data and production cold starts remain unverified. No new runtime dependencies or paid services.

Migration and rollback. Before any approved rollout, back up each institution, verify the new enrollment compound index and initialize erp_apex_decisions and erp_academic_withdrawals including the pending request uniqueness constraint. Use a replica set and MongoDB 5.0 or later for correlated lookups. No data rewrite or automatic grant required. For rollback drain pending requests, revert client and API together, preserve decision and audit collections, and review outstanding requests. Revoked grants stay revoked. Reissue through normal governance only. No production changes.

### Checkpoint verification and release decision

- In server, node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed 110 tests across 10 suites. Includes parallel sessions with different notice audiences, sections, withheld marks, bills and teachers, audit counts, correction privacy and independent withdrawal decisions.
- In client, node --test tests/*.test.js passed 35 tests. Both packages passed node node_modules/eslint/bin/eslint.js . and the client production-mode build passed with node node_modules/vite/bin/vite.js build --outDir dist/check-release.
- From repository root, node demo.mjs --test builds the synthetic bundle and runs the ordinary checks. The normal workflow passed on 4176 and 4177. Then run node client/e2e/colleges.mjs --authority for the two-college leadership checks. Both passed. Run each command separately since they use the same loopback ports. First attempts exposed a test assumption about temporary Super Admin passwords and the tenth login limit. Separate disposable fixtures now preserve normal production limits and exercise the seeded login behaviour. No production environment variables are required.
- node client/e2e/offline.mjs passed on both origins at 390 × 844 in Chrome. Explicit registration in synthetic mode verified old-cache cleanup, unrelated cache preservation, offline navigation, clearing saved exams, no cached API responses and reconnect. Automatic deployment upgrades on real devices remain unverified.
- ₹0 decision. Synthetic demo only. No staging, pilot or production approval. No provider calls or production record changes. See the subsequent checkpoint for schedule reconstruction and elective transfer tests. Institution-defined admissions, reporting and exceptional actions across other modules, signed file workflows, merchant onboarding, recovery drills on target infrastructure, retention and accessibility review remain open. Refer to release-checklist.md and upgrade-runbook.md before rollout.

## Historical schedules, transfers, admissions and attendance

| Capability | Evidence | Role and dependency | Verification and release gate |
|---|---|---|---|
| Dated timetable | server/services/timetableHistory.js, administration.js, teaching.js, server/models/Academic.js and client/src/features/teaching/Timetable.jsx | Existing timetable roles. Students use enrollment intervals, course mappings and promotion archives. | Local API and Chrome checks. Read-only as of the end of the chosen IST day. Uses recorded releases, current course labels and current faculty. Missing legacy archives, deleted catalogue entries or undocumented edits can leave gaps. No claims about physical attendance. |
| Elective equivalence | server/services/electiveSeats.js, placement.js, server/routes/registration.js, client/src/features/registrar/Transfer.jsx and support/Support.jsx | HOD preview, independent registrar approval, active approved registration and destination capacity | Matching term, batch, section eligibility, code and credits are mandatory. Rechecked at approval. Tests cover full destination, credit mismatch, preserved registration evidence, released original seat and prior academic results. Non-identical equivalents still need policy review. |
| Walk-in applications | server/routes/university.js and registry.js, client/src/features/operations/Intake.jsx and registry/Registry.jsx | Accountant with active department enrolment duty, independent admissions officer | Fees → Finance enrolment → Register a walk-in applicant. Only the tracking code is given to the applicant. Duplicate email and full intake checks, independent decision, intake binding and idempotent conversion covered. No fee or identity until conversion. No document upload, fuzzy duplicate matching or guaranteed reservation. |
| Merit review | server/models/Registry.js, server/routes/registry.js and client/src/features/registry/Registry.jsx | Admissions reviewers, MongoDB window functions | Applicants under review can have a verified score out of 100, round and evidence reference. Equal scores share rank within a programme and round. Staff retain decision authority. Private tracking omits assessments. Local API checks cover ties, filtering, version conflicts and final-state protection. Requires approved scoring policy before real use. |
| Unmarked lectures | server/services/unmarked.js, lectures.js, inbox.js and client/src/features/desk/Lectures.jsx | Assigned teacher and department head, explicit dated period | Weekly Unmarked filter and up to 100 inbox reminders from the last 30 days. Period end alone does not create absences or start a lock. A clock or legacy attendance row resolves the reminder. Unlinked weekly slots do not establish a period. |

GET /api/timetable accepts asOf in YYYY-MM-DD. POST /api/university/walk-in records an application. PATCH /api/registry/admissions/:id/merit stores a versioned assessment. GET /api/registry?view=admissions&round=DEMO returns rank before pagination. GET /api/lectures accepts filter=Unmarked.

### Delivery checkpoint

server/services/notifications.js and server/models/Operations.js use one subscription per recipient per institution with independent notice and digest leases. Leases last two minutes. A process handles one job at a time and up to 15 notice checks and 10 digest checks per cycle per institution. Retryable failures use exponential backoff, with at least one hour for HTTP 429. Five unsuccessful attempts or a permanent rejection move the job into manual review. Under Notices → Email delivery failures, a Super Admin can inspect the oldest 20 failures per type and request an audited retry. GET /api/notifications/failures and POST /api/notifications/retry never expose recipient names or message content. Existing mail credentials and opt-in rules apply.

Keep NOTIFICATION_MODE=inline for the ₹0 single API process. A separate installation can use external on the API and worker on a separate node server.js process with the same database and mail configuration. Never start a real worker against test data with production credentials. Worker mode does not listen for HTTP traffic. Server sleep delays checks. Provider deduplication windows, quota enforcement, restart under real traffic and separate worker hosting require staging verification.

Before rollout back up each institution, verify admission email and merit indexes, registration allocation indexes, release and subscription indexes. New fields are additive. Existing elective records use the original registration snapshot until a transfer. No synthetic backfill. To roll back, pause enrolment, review and notification writes, stop workers, reconcile changed elective allocations and pending deliveries and retain all archives and audit records. Older binaries ignore allocation overrides and delivery leases, so do not roll back after live writes without reconciliation.

### Programme reporting

Assignments → Course library → Programme outcome report uses GET /api/lessons?view=outcomes with pagination, sorting, session and outcome search, and a submission filter. See server/services/outcomes.js, server/routes/learning.js and client/src/features/operations/Learning.jsx. Assignment and performance read access are both required. The aggregation starts with the actor's permitted courses. Each mapped quiz submission contributes one normalised score. The target is the individual quiz goal, and a quiz with no attempts contributes no score. There are no learner identities, answer keys or raw answers in this report. Treat the figures as internal evidence only. Institutional weighting rules and regulatory templates require separate validation.

### Local test notes

Node 24 with existing dependencies. Run the API and browser suites sequentially. Overlapping them produced a 10-second temporary replica startup timeout in tests/platform.test.js. An isolated rerun passed all 110 tests. The local mail transport is mocked. No provider traffic, new dependencies or paid resources are required.

Final verification for this checkpoint. ESLint passed in both packages. From server, node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed 110 tests in 10 suites (136.133 seconds), including the new programme outcome scope and aggregate assertions, leased delivery and simulated failures. From client, node --test tests/*.test.js passed 35 tests. From the repository root, node demo.mjs --test passed both 4176 and 4177 with real synthetic APIs, including historical timetable selection, current schedule restoration, walk-in intake, review and scoring. In client with VITE_API_URL=/api, node node_modules/vite/bin/vite.js build --no-emptyOutDir passed (entry script 429.95 kB, gzip 142.27 kB). node e2e/dashboard-local.mjs passed all seven role dashboards and the platform portal using mocked API responses.

Decision. Local demonstration approved for synthetic data only. Staging, pilot and production remain unapproved. Next work includes evidence and duplicate-candidate review beyond exact email matching, seat reservation and offer-letter policy, legacy schedule gaps, broader delegated actions and official reporting rules. Separate worker process recovery, file retention, accessibility, merchant onboarding and real infrastructure recovery need independent verification. No live deployment, real email, payments or production data changes in this checkpoint.

## Admission reservations and applicant decisions after 133ff9c

### Identity and capacity

Registry reviewers can check student accounts and other applications with GET /api/registry/admissions/:id/options. The check compares email and up to five name tokens independently of order. It displays up to ten suggestions in each category. No automatic identity merges. Reviewers need to inspect the original evidence. An existing account email or another live offer for the same email blocks issuance. See server/services/admissionOffers.js and client/src/features/registry/OfferReview.jsx.

For newly offered applications, select Review and reserve seat, specify the first-semester intake and the last valid day in India, then provide an internal review reference and applicant-facing terms. POST /api/registry/admissions/:id/offer uses the shared transaction lock and records the staff action. server/models/SectionMove.js includes unexpired holds in existing capacity checks. Released and expired seats need no cleanup job. Replacement letters preserve the previous reference and response in offerHistory.

### Applicant and finance

Use Admissions → Track with the private tracking code and application email. client/src/features/registry/PublicOffice.jsx displays the printable offer. POST /api/public/offer accepts or releases only the currently reserved reference. The response timestamp and decision stay on the admission. This demonstrates possession of the application credentials only. It does not establish a verified legal signature. Staff notes and tracking secrets are excluded from the letter. Finance uses server/routes/university.js and client/src/features/operations/Intake.jsx to enrol accepted candidates into the matching intake. Retrying a completed conversion reuses the existing identity and billing.

### Rollout

No new environment variables or packages. Existing MongoDB replica set and a first-semester plan with section capacity required. server/models/Registry.js adds optional fields and a compound index. Verify index creation for each tenant before rollout. Previously offered records without letters keep the previous conversion path. Reconcile those separately with the college. For rollback, freeze intake and capacity writes, reconcile active holds and preserve response history before reverting readers or writers. Old writers cannot enforce reservations. No production migration or deployment.

### Verification and keyboard navigation

Server Jest passed 110 tests across 10 suites in 152.644 seconds. The expanded finance test in server/tests/teaching.test.js covers reordered names, role denial, a concurrent last-seat race, expiry, staff note redaction, invalid contact, release, stale references, acceptance, conversion and retry. The first test run exposed disabled subdocument IDs. The corrected offer schema gives each letter a unique reference. Both package lint checks and 35 client tests passed. node demo.mjs --test passed both local colleges with real synthetic APIs including staff review and applicant acceptance in client/e2e/colleges.mjs.

After the college run, client/src/components/ui/index.jsx switched native modal cleanup to a layout effect so the browser can restore focus before removal. The final local production build passed (429.96 kB entry, 142.27 kB gzip). client/e2e/dashboard-local.mjs passed with mocked APIs for seven roles including skip navigation, mobile keyboard entry, Tab, Escape and focus restoration. The platform portal also passed. No environment or schema changes for keyboard navigation. Revert the modal lifecycle change independently if needed.

Readiness remains limited to synthetic demonstration. Institutional sign-off on evidence, letter wording, deadlines and legacy records remains open. Broader authority controls, missing historical source records, official reporting rules, large-directory matching performance, independent accessibility testing, worker restart recovery, protected file retention, merchant setup, infrastructure restoration and load testing remain outstanding.

## Recovery and concurrent register saves after 093e1fb

### Platform recovery

server/backup/archive.js, cli.js and config.example add separate control snapshots and isolated restore targets. Tenant mode is the default and supports earlier archives without a type marker. A control snapshot cannot satisfy a college freshness check. Restores verify index definitions, document bytes, counts and finance consistency. server/tests/backup.test.js covers swapped archive types, a domain index, pending domain challenges excluded from recovery, missing institution references, pending and approved reversals, and a one-unit ledger mismatch. Follow docs/upgrade-runbook.md for variables, operator checks and rollback. No source migration or live jobs were run.

### Register backpressure

The initial node server/benchmark.mjs 10000 run met local targets at 100 concurrent requests with p95 dashboard 808 ms, fees 253 ms, marks 272 ms and register 818 ms. The initial extended run failed at 250 with a register count mismatch. The per-database 150-request queue stays bounded. server/services/teaching.js sends REGISTER_BUSY before enqueueing. client/src/api/http.js, registerRetry.js and features/teaching/Register.jsx back off with jitter up to five times on that explicit 503 only. A lost connection, stale version, changed account or departure from the register stops retries. Save confirmation still requires API success. Reverting the client first restores manual retry behaviour. No configuration changes or dependencies.

The diagnostic repeat using queue rejection text, before the stable error code, completed all writes at 250 and 500 with 136 and 1,128 busy responses respectively. At 500 the attendance p95 was 10,923 ms. Retries improve completion under synthetic overload but do not meet the latency goal. Do not infer hosted capacity from this machine.

### Local regression results

The first wrong-destination test triggered AbortError while terminating the decompression stream early. Validation now consumes the authenticated archive using its own collection allowlist and then checks destination type before any write. From server, node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed all 111 tests in 10 suites in 144.264 seconds. Both package lint checks passed. From client, node --test tests/*.test.js passed 37 tests including client/tests/registerRetry.test.js. With VITE_API_URL=/api the local Vite production build passed (entry 430.33 kB, gzip 142.48 kB). node e2e/dashboard-local.mjs passed all seven mocked role dashboards plus the platform workspace. From the root, node demo.mjs --test passed both synthetic colleges. client/e2e/colleges.mjs simulated the first 503 refusal and verified two real saves in three requests per college.

### Load evidence

From server run node benchmark.mjs 30000 --strict on a machine with sufficient resources. The harness uses a temporary replica, generated accounts and local API calls. It verifies the saved rosters, actor, audit counts and lock duration. Each row is a single burst. The one-request dashboard probes measure initial access and do not count toward warm thresholds. Times and pool wait are in milliseconds. Busy counts measure temporary queue refusals before a save. Retries count MongoDB transaction retries separately. Memory is process RSS. Each write represents one student attendance row.

The first strict run rejected 100 of 250 saves because server/services/firstRegisters.js had a separate queue without the busy code. The 111-test suite preceded the one-line fix to this second queue. The corrected strict run exercised it directly. The run exited 2 with eight p95 misses across 250 and 500 concurrent operations. All stages completed with zero final response errors after retries and verified register contents. No hosted traffic was involved.

AMD Ryzen 5 7520U with Radeon Graphics, 8 logical processors, 15 GiB RAM, Node v24.24.0, temporary database startup 2835 ms.

| Students | Request | Concurrent | Requests/s | p50 | p95 | p99 | Final errors | Busy | Retries | RSS MiB | Pool p95 | DB MiB | Writes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 | dashboard | 1 | 4 | 248 | 248 | 248 | 0 | 0 | 0 | 177 | 1 | 0.9 | 0 |
| 1000 | dashboard | 10 | 46.1 | 213 | 216 | 216 | 0 | 0 | 0 | 179 | 1 | 0.9 | 0 |
| 1000 | fees | 10 | 148.4 | 64 | 67 | 67 | 0 | 0 | 0 | 181 | 1 | 0.9 | 0 |
| 1000 | marks/mine | 10 | 97.6 | 99 | 102 | 102 | 0 | 0 | 0 | 184 | 1 | 0.9 | 0 |
| 1000 | attendance | 10 | 44.3 | 219 | 221 | 221 | 0 | 0 | 0 | 198 | 0 | 1.1 | 600 |
| 5000 | dashboard | 1 | 6.5 | 153 | 153 | 153 | 0 | 0 | 0 | 278 | 0 | 4.6 | 0 |
| 5000 | dashboard | 50 | 107.6 | 452 | 462 | 463 | 0 | 0 | 0 | 280 | 41 | 4.6 | 0 |
| 5000 | fees | 50 | 313.4 | 149 | 158 | 159 | 0 | 0 | 0 | 281 | 0 | 4.6 | 0 |
| 5000 | marks/mine | 50 | 242.9 | 195 | 204 | 205 | 0 | 0 | 0 | 281 | 0 | 4.6 | 0 |
| 5000 | attendance | 50 | 107.2 | 342 | 463 | 464 | 0 | 0 | 0 | 288 | 0 | 5.5 | 3000 |
| 10000 | dashboard | 1 | 6.8 | 147 | 147 | 147 | 0 | 0 | 0 | 306 | 0 | 10 | 0 |
| 10000 | dashboard | 100 | 141.5 | 683 | 703 | 705 | 0 | 0 | 0 | 307 | 104 | 10 | 0 |
| 10000 | fees | 100 | 355.5 | 260 | 278 | 279 | 0 | 0 | 0 | 309 | 0 | 10 | 0 |
| 10000 | marks/mine | 100 | 354.7 | 259 | 278 | 280 | 0 | 0 | 0 | 309 | 0 | 10 | 0 |
| 10000 | attendance | 100 | 113.6 | 622 | 821 | 874 | 0 | 0 | 0 | 313 | 1 | 11.7 | 6000 |
| 15000 | dashboard | 1 | 6.7 | 150 | 150 | 150 | 0 | 0 | 0 | 350 | 0 | 16.2 | 0 |
| 15000 | dashboard | 250 | 180.6 | 1321 | 1379 | 1383 | 0 | 0 | 0 | 368 | 294 | 16.2 | 0 |
| 15000 | fees | 250 | 398.7 | 573 | 620 | 624 | 0 | 0 | 0 | 372 | 0 | 16.2 | 0 |
| 15000 | marks/mine | 250 | 394.6 | 545 | 626 | 629 | 0 | 0 | 0 | 382 | 0 | 16.2 | 0 |
| 15000 | attendance | 250 | 80.9 | 1791 | 2975 | 3053 | 0 | 136 | 0 | 415 | 0 | 20.5 | 15000 |
| 30000 | dashboard | 1 | 6.7 | 149 | 149 | 149 | 0 | 0 | 0 | 448 | 0 | 34 | 0 |
| 30000 | dashboard | 500 | 181.8 | 2619 | 2737 | 2744 | 0 | 0 | 0 | 455 | 469 | 34 | 0 |
| 30000 | fees | 500 | 351.4 | 1268 | 1387 | 1396 | 0 | 0 | 0 | 454 | 0 | 34 | 0 |
| 30000 | marks/mine | 500 | 350.4 | 1226 | 1412 | 1421 | 0 | 0 | 0 | 456 | 0 | 34 | 0 |
| 30000 | attendance | 500 | 49.4 | 5497 | 9923 | 10109 | 0 | 1013 | 0 | 502 | 0 | 42.5 | 30000 |

Decision. Synthetic demo only. No staging, pilot or production approval. Next optimise high-concurrency dashboard reads and register throughput before any capacity claim. Independent accessibility testing, authority and compliance sign-off, retention and external file recovery, worker crash drills, real infrastructure recovery, verified delivery and merchant onboarding remain open. No paid services, production changes or hosted tests.

## Concurrent access and delivery recovery after 8d00a51

### Dashboard and registers

- server/middleware/auth.js prepares the HS256 verification key once per configured middleware. Verification still checks algorithm, issuer, audience, tenant, session expiry, active account and credential version on every request. Restart to load rotated configuration.
- server/routes/auth.js and server/services/overview.js, dashboard.js and studentReads.js reuse overlapping event reads per database, return personal exam counts and details from the same scoped aggregation, and share course matching within one request batch. No completed student response is cached. Faculty incomplete-mark counts now bind the actual student, batch, semester and section using MongoDB lookup variables.
- server/services/firstRegisters.js groups ordinary sections by programme, intake year and semester in the existing transaction. Elective courses and cohorts with matching transfer histories retain individual date-aware queries. Up to 48 first registers share a transaction, with at most 512 accepted initial requests per database per process. Other register changes retain the 150 limit. The larger queue exchanges earlier refusals for more outstanding requests. Verify memory on the target environment before approval. No changes to the exact 24-hour deadline, actor, roster or audit requirements.
- server/tests/teaching.test.js checks two sections, an exam with one eligible student and withheld results. server/tests/notice-worker.mjs exits inside a mock transport before the acknowledgement. A live lease must prevent delivery, then a second process attempts recovery after simulated expiry using the identical provider idempotency key. A real provider must independently honour this key. No outgoing email.

No data migration, new configuration variables or new packages. Use the existing local replica and Node 24 dependencies. Revert the application commit after draining requests to restore prior behaviour. Keep written register clocks and audit records intact. No production actions or paid resources.

### Identical baseline workload

From server run node benchmark.mjs 30000 --strict. Compared with 8d00a51, at 500 concurrent requests attendance p95 went from 9,923 to 3,345 ms, dashboard from 2,737 to 2,170 ms, fees from 1,387 to 1,410 ms and marks from 1,412 to 1,365 ms. At 250, register p95 moved from 2,975 to 1,422 ms. The earlier queue refusals fell to zero. Reads varied between runs. This is one burst per scenario with client and server on the same PC. The strict run exited 2 with seven latency misses. All correctness checks passed.

Startup 2769 ms. Times are milliseconds. One-request rows are startup probes. Final errors, busy replies and database retries are reported separately. Machine AMD Ryzen 5 7520U with Radeon Graphics, 8 logical CPUs, 15 GiB RAM, Node v24.24.0.

| Students | Request | Concurrent | Requests/s | p50 | p95 | p99 | Final errors | Busy | Retries | RSS MiB | Pool p95 | DB MiB | Writes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 | dashboard | 1 | 5.8 | 173 | 173 | 173 | 0 | 0 | 0 | 175 | 0 | 0.9 | 0 |
| 1000 | dashboard | 10 | 51.2 | 191 | 194 | 194 | 0 | 0 | 0 | 177 | 0 | 0.9 | 0 |
| 1000 | fees | 10 | 154.6 | 62 | 64 | 64 | 0 | 0 | 0 | 178 | 0 | 0.9 | 0 |
| 1000 | marks/mine | 10 | 103.3 | 93 | 97 | 97 | 0 | 0 | 0 | 180 | 0 | 0.9 | 0 |
| 1000 | attendance | 10 | 56.9 | 172 | 174 | 174 | 0 | 0 | 0 | 193 | 0 | 1.1 | 600 |
| 5000 | dashboard | 1 | 7.2 | 139 | 139 | 139 | 0 | 0 | 0 | 278 | 0 | 4.6 | 0 |
| 5000 | dashboard | 50 | 117.8 | 407 | 422 | 423 | 0 | 0 | 0 | 280 | 0 | 4.6 | 0 |
| 5000 | fees | 50 | 239.6 | 194 | 206 | 208 | 0 | 0 | 0 | 279 | 0 | 4.6 | 0 |
| 5000 | marks/mine | 50 | 220.4 | 215 | 224 | 225 | 0 | 0 | 0 | 280 | 0 | 4.6 | 0 |
| 5000 | attendance | 50 | 152.8 | 281 | 288 | 323 | 0 | 0 | 0 | 280 | 1 | 5.5 | 3000 |
| 10000 | dashboard | 1 | 6.7 | 150 | 150 | 150 | 0 | 0 | 0 | 296 | 0 | 10 | 0 |
| 10000 | dashboard | 100 | 176.4 | 540 | 564 | 565 | 0 | 0 | 0 | 298 | 0 | 10 | 0 |
| 10000 | fees | 100 | 303.8 | 286 | 323 | 326 | 0 | 0 | 0 | 300 | 1 | 10 | 0 |
| 10000 | marks/mine | 100 | 306.2 | 297 | 322 | 324 | 0 | 0 | 0 | 300 | 0 | 10 | 0 |
| 10000 | attendance | 100 | 157.4 | 574 | 589 | 630 | 0 | 0 | 0 | 312 | 0 | 11.7 | 6000 |
| 15000 | dashboard | 1 | 6 | 166 | 166 | 166 | 0 | 0 | 0 | 338 | 0 | 16.2 | 0 |
| 15000 | dashboard | 250 | 137.6 | 1607 | 1801 | 1811 | 0 | 0 | 0 | 341 | 1 | 16.2 | 0 |
| 15000 | fees | 250 | 250.9 | 921 | 987 | 993 | 0 | 0 | 0 | 339 | 0 | 16.2 | 0 |
| 15000 | marks/mine | 250 | 362 | 588 | 680 | 687 | 0 | 0 | 0 | 340 | 0 | 16.2 | 0 |
| 15000 | attendance | 250 | 166.5 | 1094 | 1422 | 1483 | 0 | 0 | 0 | 344 | 2 | 20.5 | 15000 |
| 30000 | dashboard | 1 | 6.4 | 157 | 157 | 157 | 0 | 0 | 0 | 447 | 1 | 34 | 0 |
| 30000 | dashboard | 500 | 227 | 2031 | 2170 | 2177 | 0 | 0 | 0 | 454 | 0 | 34 | 0 |
| 30000 | fees | 500 | 343.3 | 1290 | 1410 | 1449 | 0 | 0 | 0 | 452 | 0 | 34 | 0 |
| 30000 | marks/mine | 500 | 362.4 | 1193 | 1365 | 1373 | 0 | 0 | 0 | 453 | 0 | 34 | 0 |
| 30000 | attendance | 500 | 144.2 | 2545 | 3345 | 3443 | 0 | 0 | 0 | 459 | 3 | 42.5 | 30000 |


### Preconnected HTTP diagnostic

From server run node benchmark.mjs 30000 --strict --shared-http. The first two diagnostic attempts failed with ECONNREFUSED opening 250 simultaneous sockets on this Windows host. Increasing the listener backlog alone did not resolve it. The optional mode opens one local keep-alive agent per simulated client and sends health requests in waves of 32 before measuring simultaneous API requests. This excludes connection establishment from the timed burst. It does not demonstrate the ability to accept 500 cold connections. The original mode remains the default. No request counts, ownership checks or latency thresholds were relaxed.

The preconnected run exited 2 with one miss at 500 simultaneous 60-student registers. Dashboard, fee history, marks and attendance met targets through 250 concurrent users. This measures a disposable replica on one machine, without hosted networking, provider quotas or real tenant traffic.

Startup 2751 ms. Times are milliseconds. One-request rows are startup probes. Final errors, busy replies and database retries are reported separately. Machine AMD Ryzen 5 7520U with Radeon Graphics, 8 logical CPUs, 15 GiB RAM, Node v24.24.0.

| Students | Request | Concurrent | Requests/s | p50 | p95 | p99 | Final errors | Busy | Retries | RSS MiB | Pool p95 | DB MiB | Writes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 | dashboard | 1 | 6 | 168 | 168 | 168 | 0 | 0 | 0 | 198 | 0 | 0.9 | 0 |
| 1000 | dashboard | 10 | 65.8 | 151 | 152 | 152 | 0 | 0 | 0 | 199 | 0 | 0.9 | 0 |
| 1000 | fees | 10 | 217.7 | 45 | 46 | 46 | 0 | 0 | 0 | 199 | 0 | 0.9 | 0 |
| 1000 | marks/mine | 10 | 113.2 | 87 | 88 | 88 | 0 | 0 | 0 | 199 | 1 | 0.9 | 0 |
| 1000 | attendance | 10 | 64.8 | 152 | 153 | 153 | 0 | 0 | 0 | 200 | 0 | 1.1 | 600 |
| 5000 | dashboard | 1 | 6.8 | 146 | 146 | 146 | 0 | 0 | 0 | 270 | 0 | 4.6 | 0 |
| 5000 | dashboard | 50 | 201.3 | 244 | 247 | 248 | 0 | 0 | 0 | 271 | 0 | 4.6 | 0 |
| 5000 | fees | 50 | 725.9 | 66 | 68 | 68 | 0 | 0 | 0 | 270 | 0 | 4.6 | 0 |
| 5000 | marks/mine | 50 | 536.7 | 90 | 92 | 93 | 0 | 0 | 0 | 270 | 1 | 4.6 | 0 |
| 5000 | attendance | 50 | 112.8 | 386 | 395 | 440 | 0 | 0 | 0 | 271 | 0 | 5.5 | 3000 |
| 10000 | dashboard | 1 | 7.3 | 137 | 137 | 137 | 0 | 0 | 0 | 310 | 0 | 10 | 0 |
| 10000 | dashboard | 100 | 268 | 368 | 371 | 372 | 0 | 0 | 0 | 313 | 0 | 10 | 0 |
| 10000 | fees | 100 | 994.3 | 96 | 99 | 100 | 0 | 0 | 0 | 314 | 0 | 10 | 0 |
| 10000 | marks/mine | 100 | 927.4 | 103 | 106 | 107 | 0 | 0 | 0 | 317 | 1 | 10 | 0 |
| 10000 | attendance | 100 | 236.5 | 382 | 383 | 418 | 0 | 0 | 0 | 323 | 1 | 11.7 | 6000 |
| 15000 | dashboard | 1 | 7 | 143 | 143 | 143 | 0 | 0 | 0 | 368 | 0 | 16.2 | 0 |
| 15000 | dashboard | 250 | 439.7 | 557 | 566 | 567 | 0 | 0 | 0 | 377 | 0 | 16.2 | 0 |
| 15000 | fees | 250 | 1502.2 | 158 | 165 | 165 | 0 | 0 | 0 | 379 | 0 | 16.2 | 0 |
| 15000 | marks/mine | 250 | 1608.6 | 144 | 153 | 154 | 0 | 0 | 0 | 384 | 0 | 16.2 | 0 |
| 15000 | attendance | 250 | 277.2 | 569 | 847 | 891 | 0 | 0 | 0 | 402 | 2 | 20.5 | 15000 |
| 30000 | dashboard | 1 | 7.4 | 135 | 135 | 135 | 0 | 0 | 0 | 425 | 0 | 34 | 0 |
| 30000 | dashboard | 500 | 582.2 | 817 | 854 | 856 | 0 | 0 | 0 | 432 | 0 | 34 | 0 |
| 30000 | fees | 500 | 1593.6 | 291 | 308 | 309 | 0 | 0 | 0 | 434 | 0 | 34 | 0 |
| 30000 | marks/mine | 500 | 1782.9 | 255 | 273 | 276 | 0 | 0 | 0 | 439 | 0 | 34 | 0 |
| 30000 | attendance | 500 | 270.2 | 1169 | 1757 | 1826 | 0 | 0 | 0 | 510 | 2 | 42.5 | 30000 |

### Checks and release decision

From server, node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed 111 tests across 10 suites in 144.336 seconds. This included the two-process notification test and the dashboard regression. The optional HTTP diagnostic was added afterwards and run separately. All operational testing used synthetic records.

ESLint passed in both packages. From client, node --test tests/*.test.js passed 37 tests. From the root, node demo.mjs --test built the synthetic frontend and passed both local Chrome workflows on ports 4176 and 4177.

Decision. Local demonstration only. The measured bursts still miss strict latency targets. Repeat mixed workloads with real deployment constraints before approving capacity. Remaining work includes formal authority and reporting rules, evidence retention and private file recovery, independent accessibility testing, hosted recovery objectives, provider delivery verification, merchant onboarding and institutional sign-off. No hosted settings or production records changed.

## Runtime diagnostics and capacity checks after 6e67f19

- server/services/diagnostics.js, server/app.js, server/services/dashboard.js, server/seed/colleges.js and client/src/pages/HomePanels.jsx separate process liveness from database readiness, issue request IDs, record redacted access logs and show process-local request counts and backup timestamp age to authorised administrators.
- server/services/platformBudget.js, server/config/env.js, server/config/tenant.js, server/routes/platform.js, server/.env.example and client/src/pages/Platform.jsx add managed resource preflight, coalesce only overlapping dbStats calls per database and include indexes in usage. See docs/upgrade-runbook.md for all three optional limits, setup, smoke checks, limitations and rollback. No credential changes, new dependencies or real provisioning. No data migration. A transient control collection holds the provisioning lease.
- server/middleware/auth.js deduplicates session and user lookup keys within a burst. server/middleware/requests.js avoids allocating traversal entries for scalar values while retaining key and depth checks. server/services/firstRegisters.js reuses validated BSON roster IDs. An experiment increasing transaction groups to 96 registers produced a 1,824 ms p95 at 500 preconnected saves. The final version keeps the earlier 48-register maximum.

### Base policy and verification

The [base permission matrix](permission-matrix.md) is generated by server/permission-matrix.mjs. Run node permission-matrix.mjs from server only when a policy change is intended, then review the diff for accidental privilege expansion. server/tests/permissionMatrix.test.js compares the committed table with direct and middleware allow and deny decisions, including unknown roles and actions. This records the implemented policy. Duty, ownership, record and institutional policy reviews remain separate release gates. No grants changed.

From server, node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand passed 113 tests in 10 suites in 154.205 seconds including server/tests/auth.test.js and platform.test.js. The additional permission matrix test passed separately. Both packages passed lint. In client, node --test tests/*.test.js passed 37 tests. VITE_API_URL=/api node node_modules/vite/bin/vite.js build --no-emptyOutDir passed. Entry 430.68 kB, gzip 142.58 kB. node e2e/dashboard-local.mjs passed all seven mocked dashboards and the platform portal, including the storage warning and collection count.

### Performance comparison on synthetic data

The two final benchmarks were sequential. Each is one local burst per workload and includes the test client on the API host. Variance precludes attributing a precise speedup to any individual code change. The separate permission test briefly shared the machine during the default-mode run. In the original mode at 500 concurrent requests, p95 changed from 3,345 to 2,547 ms for registers, 2,170 to 1,753 ms for dashboards, 1,410 to 1,083 ms for fees and 1,365 to 1,041 ms for marks. All writes passed ownership, roster, count and clock checks. The strict run exited 2 with six latency misses. At 250, fees and marks missed the strict threshold. At 500, all four workloads missed.

From server run node benchmark.mjs 30000 --strict.

Startup 2730 ms. Times are milliseconds. One-request rows are startup probes. Final errors, busy replies and database retries are reported separately. Machine AMD Ryzen 5 7520U with Radeon Graphics, 8 logical CPUs, 15 GiB RAM, Node v24.24.0.

| Students | Request | Concurrent | Requests/s | p50 | p95 | p99 | Final errors | Busy | Retries | RSS MiB | Pool p95 | DB MiB | Writes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 | dashboard | 1 | 5.7 | 177 | 177 | 177 | 0 | 0 | 0 | 201 | 0 | 0.9 | 0 |
| 1000 | dashboard | 10 | 55.5 | 177 | 179 | 179 | 0 | 0 | 0 | 203 | 0 | 0.9 | 0 |
| 1000 | fees | 10 | 149.1 | 64 | 67 | 67 | 0 | 0 | 0 | 202 | 0 | 0.9 | 0 |
| 1000 | marks/mine | 10 | 98.7 | 99 | 101 | 101 | 0 | 0 | 0 | 203 | 0 | 0.9 | 0 |
| 1000 | attendance | 10 | 55.8 | 175 | 177 | 177 | 0 | 0 | 0 | 205 | 0 | 1.1 | 600 |
| 5000 | dashboard | 1 | 7.4 | 136 | 136 | 136 | 0 | 0 | 0 | 289 | 0 | 4.6 | 0 |
| 5000 | dashboard | 50 | 108.3 | 439 | 459 | 460 | 0 | 0 | 0 | 291 | 1 | 4.6 | 0 |
| 5000 | fees | 50 | 172.1 | 268 | 288 | 289 | 0 | 0 | 0 | 291 | 0 | 4.6 | 0 |
| 5000 | marks/mine | 50 | 197.5 | 237 | 250 | 252 | 0 | 0 | 0 | 293 | 0 | 4.6 | 0 |
| 5000 | attendance | 50 | 123.7 | 345 | 358 | 399 | 0 | 0 | 0 | 292 | 1 | 5.5 | 3000 |
| 10000 | dashboard | 1 | 8.2 | 122 | 122 | 122 | 0 | 0 | 0 | 294 | 0 | 10 | 0 |
| 10000 | dashboard | 100 | 193.2 | 496 | 514 | 515 | 0 | 0 | 0 | 295 | 0 | 10 | 0 |
| 10000 | fees | 100 | 317.2 | 283 | 310 | 313 | 0 | 0 | 0 | 295 | 0 | 10 | 0 |
| 10000 | marks/mine | 100 | 320.9 | 285 | 308 | 310 | 0 | 0 | 0 | 295 | 0 | 10 | 0 |
| 10000 | attendance | 100 | 167.9 | 531 | 549 | 590 | 0 | 0 | 0 | 302 | 1 | 11.7 | 6000 |
| 15000 | dashboard | 1 | 7.5 | 133 | 133 | 133 | 0 | 0 | 0 | 347 | 0 | 16.2 | 0 |
| 15000 | dashboard | 250 | 261.6 | 893 | 947 | 952 | 0 | 0 | 0 | 358 | 0 | 16.2 | 0 |
| 15000 | fees | 250 | 295.1 | 791 | 842 | 845 | 0 | 0 | 0 | 361 | 0 | 16.2 | 0 |
| 15000 | marks/mine | 250 | 491.9 | 420 | 500 | 504 | 0 | 0 | 0 | 371 | 0 | 16.2 | 0 |
| 15000 | attendance | 250 | 194.8 | 888 | 1209 | 1271 | 0 | 0 | 0 | 395 | 2 | 20.5 | 15000 |
| 30000 | dashboard | 1 | 7.9 | 126 | 126 | 126 | 0 | 0 | 0 | 433 | 0 | 34 | 0 |
| 30000 | dashboard | 500 | 281.4 | 1620 | 1753 | 1759 | 0 | 0 | 0 | 438 | 0 | 34 | 0 |
| 30000 | fees | 500 | 456.5 | 955 | 1083 | 1090 | 0 | 0 | 0 | 437 | 0 | 34 | 0 |
| 30000 | marks/mine | 500 | 473.6 | 882 | 1041 | 1050 | 0 | 0 | 0 | 438 | 0 | 34 | 0 |
| 30000 | attendance | 500 | 188 | 1876 | 2547 | 2633 | 0 | 0 | 0 | 487 | 2 | 42.5 | 30000 |

The separate preconnected diagnostic uses node benchmark.mjs 30000 --strict --shared-http. At 500 requests, dashboard, fees and marks met the thresholds but were slower than the previous preconnected sample. Attendance p95 changed from 1,757 to 1,721 ms. The run exited 2 with one miss. This mode measures already established sockets and cannot represent simultaneous connection setup.

Startup 2709 ms. Times are milliseconds. One-request rows are startup probes. Final errors, busy replies and database retries are reported separately. Machine AMD Ryzen 5 7520U with Radeon Graphics, 8 logical CPUs, 15 GiB RAM, Node v24.24.0.

| Students | Request | Concurrent | Requests/s | p50 | p95 | p99 | Final errors | Busy | Retries | RSS MiB | Pool p95 | DB MiB | Writes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 | dashboard | 1 | 6 | 166 | 166 | 166 | 0 | 0 | 0 | 179 | 0 | 0.9 | 0 |
| 1000 | dashboard | 10 | 56.7 | 175 | 176 | 176 | 0 | 0 | 0 | 181 | 0 | 0.9 | 0 |
| 1000 | fees | 10 | 209.3 | 47 | 48 | 48 | 0 | 0 | 0 | 182 | 0 | 0.9 | 0 |
| 1000 | marks/mine | 10 | 112.3 | 88 | 89 | 89 | 0 | 0 | 0 | 186 | 1 | 0.9 | 0 |
| 1000 | attendance | 10 | 60.3 | 164 | 165 | 165 | 0 | 0 | 0 | 199 | 1 | 1.1 | 600 |
| 5000 | dashboard | 1 | 8.5 | 117 | 117 | 117 | 0 | 0 | 0 | 280 | 0 | 4.6 | 0 |
| 5000 | dashboard | 50 | 173.5 | 284 | 287 | 288 | 0 | 0 | 0 | 281 | 0 | 4.6 | 0 |
| 5000 | fees | 50 | 683.1 | 70 | 72 | 72 | 0 | 0 | 0 | 283 | 1 | 4.6 | 0 |
| 5000 | marks/mine | 50 | 571.6 | 84 | 87 | 87 | 0 | 0 | 0 | 283 | 0 | 4.6 | 0 |
| 5000 | attendance | 50 | 201.2 | 219 | 222 | 246 | 0 | 0 | 0 | 286 | 1 | 5.5 | 3000 |
| 10000 | dashboard | 1 | 7.4 | 135 | 135 | 135 | 0 | 0 | 0 | 302 | 1 | 10 | 0 |
| 10000 | dashboard | 100 | 274.4 | 360 | 364 | 364 | 0 | 0 | 0 | 303 | 1 | 10 | 0 |
| 10000 | fees | 100 | 1040.9 | 91 | 94 | 95 | 0 | 0 | 0 | 303 | 0 | 10 | 0 |
| 10000 | marks/mine | 100 | 947.9 | 101 | 104 | 104 | 0 | 0 | 0 | 302 | 1 | 10 | 0 |
| 10000 | attendance | 100 | 248.1 | 370 | 371 | 398 | 0 | 0 | 0 | 309 | 1 | 11.7 | 6000 |
| 15000 | dashboard | 1 | 7.3 | 137 | 137 | 137 | 0 | 0 | 0 | 340 | 0 | 16.2 | 0 |
| 15000 | dashboard | 250 | 438.7 | 553 | 566 | 567 | 0 | 0 | 0 | 350 | 0 | 16.2 | 0 |
| 15000 | fees | 250 | 1400 | 168 | 177 | 177 | 0 | 0 | 0 | 353 | 0 | 16.2 | 0 |
| 15000 | marks/mine | 250 | 1200.7 | 187 | 205 | 206 | 0 | 0 | 0 | 357 | 1 | 16.2 | 0 |
| 15000 | attendance | 250 | 267.7 | 597 | 880 | 922 | 0 | 0 | 0 | 374 | 2 | 20.5 | 15000 |
| 30000 | dashboard | 1 | 8.5 | 118 | 118 | 118 | 0 | 0 | 0 | 443 | 1 | 34 | 0 |
| 30000 | dashboard | 500 | 529.8 | 911 | 940 | 941 | 0 | 0 | 0 | 448 | 0 | 34 | 0 |
| 30000 | fees | 500 | 1262.1 | 368 | 385 | 390 | 0 | 0 | 0 | 448 | 1 | 34 | 0 |
| 30000 | marks/mine | 500 | 1510.2 | 296 | 325 | 327 | 0 | 0 | 0 | 450 | 1 | 34 | 0 |
| 30000 | attendance | 500 | 276.1 | 1128 | 1721 | 1791 | 0 | 0 | 0 | 476 | 2 | 42.5 | 30000 |

### Final verification and decision

From the root, node demo.mjs --test passed both local Chrome workflows on ports 4176 and 4177 against synthetic APIs. After adding tenant counter isolation and competing allocation assertions, the targeted platform and permission suites passed five tests across two suites in 13.729 seconds. The repository now has 114 distinct server tests checked across the full and supplementary runs.

Demo only. No approval for real records, staging, pilot or production. Outstanding work includes a sustained mixed load drill, the unresolved 500-register target, cold connection limits, approval of staff duties and reporting rules, private file retention and recovery, independent accessibility review, live delivery and recovery drills and merchant onboarding. No deployment or real data changes.

## Sustained mixed workload after 8ac5ecb

From server run node benchmark.mjs 30000 --mixed --strict. The existing single-operation modes remain available. Mixed mode seeds only a disposable local replica, preconnects clients and measures the selected size for at least 60 seconds. Each client waits for its response and immediately sends another request. Each repeating 20-request sequence interleaves six dashboard requests, seven fee reads, six result reads and one 60-student first-register write. The starting offset varies by client. A shared synthetic teacher submits registers across distinct course, period and date keys. Individual student tokens verify ownership on reads. This is a single college test with no think time, a 50-connection pool and load generator on the API host. It cannot model multiple deployed institutions or establish hosted capacity.

server/services/firstRegisters.js keeps a pending group open while earlier transactions commit and detaches it before the write begins. Transactions retain the 48-register cap. server/services/overview.js groups career and service counts by student, runs independent reads concurrently and calculates fee totals and monthly payments in one scoped aggregation. server/services/student.js indexes enrollment results by student. server/services/studentReads.js and teaching.js load enrollment and marks in parallel and match courses before populating programmes. Withheld grades and records belonging to other users must remain private.

### Accessibility and regression checks

client/src/components/layout/FindPage.jsx keeps the selected option within a changing result list, ignores Enter during input composition and announces results and keyboard instructions. Shell.jsx focuses the named workspace when navigating to a different path. client/e2e/dashboard-local.mjs exercises Ctrl+K, arrow wrap, selection, Escape and focus restoration. These are automated checks, not an independent accessibility certification.

server/services/operations.js now builds the general list cursor only when needed. A separate experiment with per-owner top-N invoice grouping had a worse measured fee p95 of 681 ms and was discarded. The original scoped query remains. server/tests/teaching.test.js exercises concurrent personal fee totals, page boundaries, equal creation timestamps, newest and oldest ordering, separate pending career offers and campus requests. No migration, new environment variables, subscriptions or services. Rollback requires draining writes and reverting the application commit, with all existing register clocks and audit rows preserved.

From server run node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand. All 115 tests in 11 suites passed in 141.524 seconds. Both package linters and 37 client tests passed. From client, set VITE_API_URL=/api and run node node_modules/vite/bin/vite.js build --no-emptyOutDir and node e2e/dashboard-local.mjs. The production build passed (entry 431.30 kB, gzip 142.79 kB). Seven mocked role dashboards and the platform portal passed.

### Sustained performance evidence

Use 15000 instead of 30000 in the mixed command for the 250-client case. AMD Ryzen 5 7520U, 8 logical processors, 15 GiB, Node v24.24.0. Times below are milliseconds. The baseline used the same mixed driver on the previous application. It was run before the batching and read changes. Each run started with its own disposable replica. No cross-run cache or production traffic. All requests returned the expected ownership and values checked by the driver. Failures would stop the run. Recorded transaction retries, register queue refusals and p95 connection pool wait were all zero.

| Run | Clients | Operation | Requests | Requests/s | p50 | p95 | p99 |
|---|---|---|---|---|---|---|---|
| Baseline | 500 | dashboard | 13470 | 222.4 | 786 | 1201 | 1449 |
| Baseline | 500 | fees | 15641 | 258.3 | 272 | 434 | 504 |
| Baseline | 500 | marks/mine | 13525 | 223.4 | 423 | 651 | 774 |
| Baseline | 500 | attendance | 2291 | 37.8 | 4035 | 5045 | 5246 |
| Final | 250 | dashboard | 15445 | 256.9 | 415 | 552 | 617 |
| Final | 250 | fees | 18000 | 299.4 | 198 | 304 | 361 |
| Final | 250 | marks/mine | 15412 | 256.3 | 224 | 321 | 386 |
| Final | 250 | attendance | 2560 | 42.6 | 508 | 727 | 903 |
| Final | 500 | dashboard | 16163 | 267.7 | 782 | 1034 | 1141 |
| Final | 500 | fees | 18750 | 310.6 | 374 | 543 | 595 |
| Final | 500 | marks/mine | 16151 | 267.5 | 456 | 598 | 677 |
| Final | 500 | attendance | 2713 | 44.9 | 1003 | 1436 | 1515 |

| Case | Startup ms | Traffic ms | Requests | Verified attendance rows | Peak process MiB | Data MiB | Strict exit |
|---|---|---|---|---|---|---|---|
| Baseline 500 | 2677 | 60554 | 44927 | 137460 | 586 | 66.1 | 2 |
| Final 250 | 2530 | 60126 | 51417 | 153600 | 512 | 57.2 | 0 |
| Final 500 | 2672 | 60372 | 53777 | 162780 | 589 | 73.3 | 2 |

The final 500-client run improved register p95 by 71.5% and reduced dashboard and result p95. Fee p95 regressed from 434 to 543 ms. At 500 the dashboard missed its 1,000 ms target by 34 ms, fees missed 500 ms by 43 ms and marks missed 500 ms by 98 ms. Final 250-client timings were below all four targets. The 500-client test also exceeded 512 MiB process RSS on the combined generator and server. No claim about hosted capacity follows from these measurements. There is no production approval.

### Final local checks

From the root, node demo.mjs --test passed both disposable Chrome journeys (client/e2e/colleges.mjs), including keyboard search from attendance to the correct personal profile and focus on the new workspace. Then node client/e2e/offline.mjs passed mobile offline checks for both origins. No real email, external hosting, payment or production database activity.

Decision. Synthetic demonstration only. Further release work includes reducing read latency under 500 mixed clients, sustained multi-institution and cold-connection tests on representative infrastructure, formal authority and reporting approval, private file retention and recovery, an independent accessibility review, verified live email and disaster recovery, and merchant onboarding. Provider and institution approval gates remain in docs/release-checklist.md.

## Sustained traffic across institutions after 7e2ed0e

### Student read latency

- server/middleware/auth.js fetches sessions and active accounts concurrently after token verification. Session ownership, credential version and expiry must still match. Student dashboard, fee and marks reads skip document hydration only for accounts with an explicit completed password change.
- server/services/overview.js and student.js start the schedule and transcript as soon as the student's scoped courses arrive. Attendance reuses the same course list and returns only the existing public fields. studentReads.js joins program details in the result query while retaining raw program IDs for cohort checks. exams.js overlaps independent due-list reads and keeps publication transactional.
- server/models/Operations.js adds an invoice index on student, createdAt descending and _id descending for stable first-page reads. Review storage and query plans before enabling it in each hosted database. server/app.js disables automatic ETags on this no-store API.
- server/config/tenant.js shares pending institution queries only within one directory database and host. CORS and isolation reuse one request snapshot. Separate requests check the directory again. server/tests/platform.test.js covers suspension during concurrent access, origin handling and independent disabled-module arrays.

### Multi-institution verification

From server on Node 24 run node benchmark.mjs 15000 --mixed --two-colleges --strict. Both synthetic institutions share one HTTP endpoint, MongoDB replica and 50-connection pool. Each has 15,000 students and 250 clients. Both use overlapping emails and roll numbers with different program codes, marks and invoice titles. Before traffic, each institution rejects the other's student token on dashboard, fees and marks. Barriers synchronize the start and defer database verification until both finish. Each response is checked, then each database is checked for register, teacher, roster, audit, version history, 24-hour clock and attendance ownership. Retry and pool statistics cover the shared process. RSS includes the generator and must not be added across colleges.

The comparison command is node benchmark.mjs 30000 --mixed --strict. Both modes use the same 60-second closed-loop mix described above. The two-college test splits clients evenly and exercises distinct sessions. Neither mode covers uneven tenant sizes, long-term drift, multiple API replicas, cold starts or external network latency.

Rollback by reverting this commit and restarting the API. The additive index can remain for older code. No migration, new environment variables, paid dependencies or production operations are required for local checks.

### Local measurements

Same machine as the previous mixed run. Times are p95 milliseconds. First two-college measurements already include parallel auth and exam queries and in-flight tenant resolution. Intermediate measurements include the program join, fee index and request-scoped directory lookup. Final measurements also include dashboard scheduling, course reuse and ETag removal.

| Run | Dashboard | Fees | Marks | Attendance |
|---|---:|---:|---:|---:|
| Strict upper bound | 1000 | 500 | 500 | 1500 |
| Previous single | 1034 | 543 | 598 | 1436 |
| Intermediate single | 940 | 448 | 506 | 1676 |
| Final single | 950 | 519 | 616 | 1828 |
| First north | 1674 | 704 | 1032 | 1945 |
| First south | 1507 | 767 | 970 | 2090 |
| Intermediate north | 1167 | 585 | 765 | 1874 |
| Intermediate south | 1155 | 594 | 780 | 1826 |
| Final north | 875 | 514 | 662 | 1748 |
| Final south | 945 | 507 | 664 | 1733 |

The final single run checked 55,143 operations and 166,500 attendance rows. The final paired run checked 25,600 north and 25,450 south operations, including 76,500 and 77,220 attendance rows respectively. No failed correctness checks, queue refusals or transaction retries. Pool wait p95 was zero milliseconds. Peak process RSS reached 599 MiB single and 594 MiB paired. Both strict commands exited 2. Only dashboard consistently passed. Single-college marks and attendance regressed against the previous run. Timing differences across samples cannot isolate the contribution of any individual change.

Release remains blocked. Measure event-loop and database time separately with a dedicated load generator, test longer and uneven workloads and verify hosted memory independently. The institutional, accessibility, retention, recovery, mail and payment approvals in the release checklist remain open. No production data accessed or deployment requested.

Regression checks passed. Server Jest ran 116 tests across 11 suites. Client Node ran 37 tests. Both ESLint checks, the Vite build and both disposable Chrome journeys via node demo.mjs --test passed.

## Isolated API latency and memory after 4283675

### Student reads and first registers

The dashboard reuses one student enrollment for notice audience, daily profile and current program information. Only the public enrollment fields are returned. Each transcript uses its own scoped course snapshot and loads missing historical courses by the student's marks. Standalone transcripts still resolve their own scope. See server/services/studentReads.js, overview.js, operations.js, student.js and teaching.js. The concurrent dashboard test in server/tests/teaching.test.js checks the enrollment projection, sections, withholding and results.

server/services/transfers.js and planner.js overlap release discovery with transfer processing. Publication still follows the transfers and rechecks status and authority in the transaction. server/config/rules.js, routes/auth.js and services/exams.js overlap reading the current rules with publishing approved exams that use stored scales. server/services/firstRegisters.js uses a single transactional course aggregation with limited lookups for existing clocks, attendance and lectures. Existing records still go through the normal version and correction checks.

### Test setup and rollback

See README for commands. server/benchmark.mjs keeps compact student identifiers and forks server/benchmarkApi.mjs when requested. The API uses only the disposable local replica. RSS, event-loop and checkout measurements span the shared traffic interval. The API pool, memory and retry fields are process-wide. Per-college counts and latencies remain separate. The generator uses the original closed-loop mix, attendance checks and token isolation checks. Measurements exclude fixture creation and the final database scan.

No database migration or required environment change. server/config/env.js validates MONGO_POOL_SIZE from 1 through 30 and server/server.js preserves 10 by default. Tests in server/tests/pool.test.js check defaults and invalid values. server/package.json adds an opt-in bounded start script. Restart using the original start command to remove the heap settings. Revert this commit and restart to restore prior read and register paths. Production deployment and data remain untouched.

### Measurements with separate processes

Node 24.24.0, 15 GiB reported RAM, Ryzen 5 7520U. Local closed-loop traffic with 500 preconnected clients, using the same four path mix as before. Paired runs use 250 clients and 15,000 students per campus. The initial single-campus isolated reference on the prior application, unbounded heap and a 50-connection API pool measured 714/367/487/1395 ms p95 and 413 MiB peak API RSS. Process layout, pool size, duration and heap settings matter. Do not interpret the previous combined-process RSS as API memory savings.

Final bounded runs below use the README commands. For the second paired run set MONGO_POOL_SIZE=18 in the benchmark shell. Times are p95 milliseconds. The API peak is shared across campuses in a paired run.

| Campus | Seconds | Pool | Dashboard | Fees | Marks | Attendance | API peak MiB | Attendance rows |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| North | 180 | 10 | 721 | 436 | 528 | 1666 | 215 | 293640 |
| South | 180 | 10 | 682 | 427 | 539 | 1521 | 215 | 298500 |
| North | 180 | 18 | 704 | 441 | 538 | 1484 | 220 | 288660 |
| South | 180 | 18 | 704 | 432 | 532 | 1523 | 220 | 289740 |
| Single | 60 | 10 | 726 | 424 | 505 | 1837 | 207 | 208440 |

All three bounded tests returned exit 2. The 512 MiB sampled API RSS gate passed. Dashboard and fees met their strict targets of 1000 and 500 ms. Marks remained above 500 ms in every bounded run. Only North at 18 connections met 1500 ms attendance. Neither test of two colleges had queue refusals, transaction retries or a failed isolation or write check. The 10-connection and 18-connection paired tests ended at 210 and 216 MiB respectively. Pool checkout p95 was 77 and 52 ms. Event loop delay p95 was 47 and 76 ms. Increasing pool size did not consistently improve results, so the default remains unchanged. An experiment overlapping discovery of due exams with section transfers increased pool wait to 90 ms and was removed.

### Like-for-like reference and release decision

From server, node benchmark.mjs 30000 --mixed --isolated --strict repeated the original single-college isolated test with the benchmark's 50-connection pool and default V8 settings. All targets passed with 73,915 operations including 221,820 attendance rows. Dashboard p95 fell from 714 to 604 ms and marks from 487 to 462 ms. Fees rose from 367 to 373 ms, attendance from 1395 to 1408 ms and sampled API peak from 413 to 416 MiB. One sample per version cannot establish statistical significance. The 50-connection benchmark is outside the supported service configuration. It provides a local comparison only.

All 118 Jest tests in 12 suites and 37 client tests passed. Both ESLint runs, the Vite build and two disposable Chrome journeys passed. The tests include eight simultaneous readers during scheduled exam publication and a single version increment.

Release remains blocked. The tighter memory settings met the local RSS goal but service-profile marks and attendance still require optimization. The three-minute runs do not establish long-term stability or performance under asymmetric demand. Hosted resource validation, academic authority and retention sign-off, independent accessibility review, verified mail delivery, recovery drills and merchant approval remain open. No hosted settings or data changed.

## Extended multi-institution stability after c4c5b43

### Query changes

- server/services/firstRegisters.js retrieves ordinary roster members and an indication of prior transfers with the course eligibility query inside the active transaction. Only student IDs are joined. Electives and historical moves use the existing date-specific membership query. The teacher check, version checks, writes and audit rules still apply.
- server/services/overview.js groups students by the complete notice audience and expiry filter. It counts shared notices once and adds only each author's own non-overlapping notices. server/services/exams.js reads approved exams and supplements with one database checkout via $unionWith and rechecks each release in a transaction.
- server/tests/teaching.test.js checks overlapping authorship, expiry and a first register entered after a student moved sections. The fixture uses only the temporary replica.
- Short experiments combining dashboard joins, lengthening the batch timer and prefetching transcript scope increased latency. The final branch excludes those changes.

### Reproduction

From server with MONGO_POOL_SIZE unset, run node benchmark.mjs 15000 --mixed --two-colleges --isolated --bounded --service-pool --extended --strict. server/benchmark.mjs runs six minutes of measured traffic after seeding and warming sockets. server/benchmarkApi.mjs samples the shared API RSS every 100 ms. The per-minute request samples are assigned by start time and include the response latency of work finishing after the final minute. Whole-run gates are unchanged. The register check streams clocks and attendance, tracking outstanding student positions with one bit per student for the synthetic 60-person sections. This avoids retaining all clock documents and a set of IDs for each register.

No new dependency, migration or deployment configuration. Revert this commit and restart to restore the previous queries. No production data is required.

### Six-minute run

The two institutions shared one API and a ten-connection pool. Each had 15,000 students and 250 active clients. Both ran for 360,329 ms. The driver completed 393,263 operations. It verified 588,000 North and 591,120 South attendance rows, including individual membership and status, clocks, register histories and audit counts. No correctness failures, queue refusals or transaction retries were observed. Both directions of crossed student tokens were rejected before the measurement.

| Institution and path | Requests | Overall p95 ms | p99 ms | Minute 1 | 2 | 3 | 4 | 5 | 6 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| North dashboard | 58817 | 671 | 797 | 779 | 649 | 644 | 630 | 666 | 671 |
| North fees | 68570 | 441 | 517 | 488 | 413 | 447 | 399 | 443 | 453 |
| North marks | 58792 | 547 | 627 | 623 | 515 | 511 | 521 | 549 | 530 |
| North attendance | 9800 | 1431 | 1599 | 1546 | 1318 | 1382 | 1427 | 1434 | 1591 |
| South dashboard | 59223 | 689 | 802 | 777 | 627 | 631 | 652 | 695 | 671 |
| South fees | 69030 | 427 | 503 | 484 | 417 | 403 | 411 | 428 | 430 |
| South marks | 59179 | 545 | 626 | 622 | 512 | 493 | 527 | 552 | 536 |
| South attendance | 9852 | 1451 | 1694 | 1563 | 1405 | 1315 | 1300 | 1480 | 1503 |

Shared API RSS peaks by minute were 217, 222, 217, 216, 217 and 218 MiB. RSS started at 103 and ended at 216 MiB. Event-loop delay p95 was 48 ms and database checkout p95 was 79 ms. There was no steady increase in minute peaks. This observation does not exclude leaks over longer periods. The generator peaked separately at 485 MiB.

Strict exit 2. Both institutions passed the overall dashboard, fees, attendance and memory thresholds. Attendance exceeded 1500 ms in minutes one and six on both campuses. The earlier three-minute ten-connection run reported attendance p95 of 1666 and 1521 ms. Marks increased from 528 and 539 to 547 and 545 ms, still above 500 ms. Runs of different duration and background activity cannot establish a causal speedup.

A separate one-minute experiment combining mark and enrollment reads yielded 543 and 557 ms p95. It did not improve both colleges and was reverted. The retained code passed 120 Jest tests across 12 suites, 37 client tests, both ESLint runs, the Vite build and both disposable Chrome journeys.

Release remains blocked by marks latency, intermittent attendance slowdowns and the outstanding institutional, accessibility, recovery and provider checks in the release checklist. A six-minute local test on evenly split synthetic traffic cannot establish hosted capacity, multi-hour stability or performance with skewed traffic. No hosted changes or production data access.

## Academic request latency and two-hour stability after 2be2558

### Changes and verification scope

server/services/academicReadiness.js combines the latest rules and bounded checks for due transfers, timetable releases, exams and supplements in one database call. The middleware in server/routes/auth.js runs after authentication, password enforcement and export limiting. It applies to the dashboard, personal marks, fee history and attendance submissions. server/config/rules.js uses the resulting rules only for that request. The existing ordered processing and transactional authority checks handle pending work. The in-flight lookup is scoped to one institution's connection and does not retain completed decisions. server/tests/teaching.test.js checks due publication triggered by concurrent personal marks reads, modified academic rules and a transfer with revoked authority on a fee request.

server/benchmark.mjs now supports an uneven 350/150 split as well as cookie rotation and a two-hour paced mode. The README lists commands and fixture settings. No changes to production token lifetime, rate limits, credentials, pool, storage or deployment settings. Roll back by reverting this commit and restarting the API. No migration is necessary.

### Renewal check

The one-minute renewal smoke test exercised 100 clients per college. All 202 synthetic accounts rotated their cookies and retained their original user and institution. The run verified 79,020 North and 79,080 South attendance rows. The API peaked at 201 MiB and all aggregate thresholds passed.

### Two-hour endurance result

Exit 0. Two synthetic institutions shared one loopback API and ten database connections. The test used 100 paced clients and 10,000 students at each institution. Each client waited 1.5 seconds between operations. Both institutions used the same emails and roll numbers. This run measured long-lived sessions and database growth. The saturation tests below omit the pause.

| Institution | Operation | Samples | p95 ms | p99 ms | Worst minute p95 ms |
|---|---|---:|---:|---:|---:|
| North | Dashboard | 138936 | 86 | 105 | 206 |
| North | Fees | 162103 | 53 | 67 | 124 |
| North | Marks | 138949 | 60 | 77 | 142 |
| North | Attendance | 23147 | 156 | 185 | 544 |
| South | Dashboard | 138914 | 87 | 108 | 213 |
| South | Fees | 162088 | 54 | 67 | 134 |
| South | Marks | 138927 | 59 | 76 | 159 |
| South | Attendance | 23161 | 154 | 186 | 324 |

926,225 measured operations over 120 minutes. In addition, 202 accounts renewed through HTTP nine times each (1,818 successful rotations). Cross-institution tokens were rejected. The scan verified 1,388,820 North and 1,389,660 South attendance rows and their corresponding rosters, audit counts, versions and 24-hour lock intervals. Zero register queue refusals or transaction retries. Each endpoint had samples in every minute and even its worst minute passed the p95 goal.

API RSS started at 99 MiB, peaked at 197 MiB in minute 11, and ended at 193 MiB. Minute peaks were 190 to 192 MiB during minutes 31 to 60 and 192 to 194 MiB over the last 30 minutes. This small increase merits monitoring on longer runs. The peak excludes the load generator (361 MiB) and database. Pool wait p95 was 4 ms and event-loop delay p95 was 20 ms.

### Six-minute saturation results

Both runs used 500 clients, 15,000 students per institution, a ten-connection pool, bounded V8 settings and no think time. In server run node benchmark.mjs 15000 --mixed --two-colleges --isolated --bounded --service-pool --extended --strict and add --uneven for the second run. Both strict commands exited 0. All times are milliseconds. The last two columns report the slowest individual minute on the two historically sensitive endpoints.

| Campus | Clients | Dashboard p95 | Fees p95 | Marks p95 | Attendance p95 | Worst marks p95 | Worst attendance p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| North | 250 | 578 | 410 | 451 | 1291 | 476 | 1325 |
| South | 250 | 578 | 398 | 446 | 1262 | 486 | 1375 |
| North | 350 | 612 | 419 | 457 | 1496 | 499 | 1602 |
| South | 150 | 549 | 391 | 443 | 1189 | 472 | 1231 |

The equal split completed 459,291 operations and checked 1,378,440 attendance rows. All per-minute p95 targets passed. The earlier equal run measured marks at 547/545 ms and attendance at 1431/1451 ms for North/South respectively. The new samples showed improvement, although single runs cannot establish statistical significance. Peak shared API RSS was 222 MiB. Pool wait p95 was 73 ms.

The uneven split completed 455,393 operations and verified 1,366,080 attendance rows. API RSS peaked at 226 MiB. Pool wait p95 was 71 ms. Both tests recorded zero queue refusals and transaction retries. North had only 4 ms of headroom on aggregate attendance p95 and an attendance p99 of 1800 ms. Its worst minute missed the threshold by 102 ms. The overall gate does not guarantee every minute or every response meets the target.

### Verification and release status

120 Jest tests across 12 suites, 37 client tests, both linters, the Vite build and both disposable Chrome journeys passed. No paid services, production records or hosted configuration changes. These observations cover a local API, synthetic accounts and a temporary MongoDB replica on one machine. The two-hour test was paced and did not simulate 500 continuously busy clients. Hosted capacity, extended traffic under skew, institutional and accessibility sign-off, recovery objectives, provider delivery and merchant checks remain open. Monitor North attendance tails under heavier traffic before making any production commitment.

## Extended uneven traffic and attendance after 70f17d8

### Changes

server/config/tenant.js and server/services/academicReadiness.js share an exact request predicate for attendance submissions. Institution availability, subscription and module checks remain in isolation middleware. The authenticated register path runs quota measurement and the academic queue lookup together and waits for both before allowing any scheduled work or register save. Other writes keep the earlier quota gate. server/services/firstRegisters.js projects only course fields needed for validation, a history flag and roster identifiers. Elective and historical registrations still use the date-sensitive fallback. No storage result persists across completed checks.

server/benchmark.mjs adds 12-minute uneven saturation and supports the same 70/30 client split in its two-hour paced run. See README for exact commands. The data and initial tokens are synthetic. The regular session expiry, role checks and rate limits apply. Both runs use a shared API, isolated from the driver, with the default ten database connections and optional bounded V8 settings. No new dependency, schema migration or hosted change. Roll back by reverting this commit and restarting the API.

### Twelve minutes without client pauses

Both runs used 350 North and 150 South clients, 15,000 students per institution, a 60-row first register per attendance operation and the same four-operation workload. Times are milliseconds. The previous six-minute 350/150 run used ten connections and measured 1496 ms North attendance with a worst minute of 1602 ms. The new one-minute pilot measured 1369 ms but missed North marks at 520 ms. Different durations and local load make these observations unsuitable for isolating the effect of any one change.

| Pool | Campus | Dashboard p95 | Fees p95 | Marks p95 | Attendance p95 | Attendance p99 | Worst attendance minute p95 |
|---|---|---:|---:|---:|---:|---:|---:|
| 10 | North | 661 | 433 | 464 | 1585 | 1907 | 2376 |
| 10 | South | 568 | 396 | 452 | 1197 | 1453 | 1433 |
| 16 | North | 638 | 428 | 458 | 1376 | 1635 | 1566 |
| 16 | South | 569 | 402 | 444 | 1093 | 1249 | 1170 |

| Pool | Operations | Attendance rows verified | Checkout p95 ms | Event-loop p95 ms | Peak API MiB | Strict exit |
|---|---:|---:|---:|---:|---:|---:|
| 10 | 883192 | 2650140 | 74 | 44 | 222 | 2 |
| 16 | 890833 | 2672880 | 53 | 67 | 219 | 0 |

The 16-connection run reduced observed North attendance p95 by 209 ms (13.2%) relative to 10. Both use the same new code. Pool pressure fell, while event-loop delay increased. Zero register refusals and transaction retries in both runs. At 16 connections only North attendance in minute 12 exceeded its minute threshold. The aggregate test does not enforce every minute. The intermediate six-minute 16-connection run also passed the aggregate goals at 1377/1077 ms attendance with 218 MiB peak API RSS. The 16-connection setting is optional. The default and hosted settings remain unchanged.

### Two hours of paced uneven traffic

Exit 0. Both institutions used 10,000 synthetic students and shared the optional 16-connection API pool. North ran 140 clients and South ran 60. Each client waited 1.5 seconds after an operation. This checks long-lived sessions and continued record growth separately from saturation. No endpoint missed its p95 goal in any of the 120 measured minutes.

| Campus | Dashboard p95 ms | Fees p95 ms | Marks p95 ms | Attendance p95 ms | Attendance p99 ms | Worst attendance minute p95 ms | Rows verified | Cookie rotations |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| North | 87 | 54 | 59 | 152 | 182 | 229 | 1944660 | 1269 |
| South | 81 | 54 | 59 | 143 | 170 | 273 | 834120 | 549 |

926,157 measured operations and 1,818 verified HTTP refreshes. All 202 accounts renewed nine times. Database checks validated 46,313 registers and 2,778,780 attendance rows. No queue refusals, transaction retries or failed correctness checks. The API rose from 98 MiB at the start to a 196 MiB peak and ended at 194 MiB. The last 30 minute peaks ranged from 193 to 194 MiB. Pool wait p95 was 1 ms and event-loop delay p95 was 20 ms. The separate client process peaked at 357 MiB. The measurements do not include database memory or establish performance on a free hosted instance.

### Checks and release decision

Server Jest passed 122 tests across 12 suites. Client Node passed 37 tests. Both ESLint runs, Vite build and two disposable Chrome journeys passed. server/tests/platform.test.js checks isolation during quota exhaustion, failed measurements, recovery and cross-institution authentication. Production approval remains open. Validate provider capacity, recurring attendance tail spikes, hosted recovery, delivery, accessibility and institutional sign-off before a pilot. No real records, deployments or hosted settings changed.

## Capacity retest after 7bcca02

Local synthetic tests only. No migration or provider configuration required. In server, set MONGO_POOL_SIZE=16 and run node benchmark.mjs 15000 --mixed --two-colleges --isolated --bounded --service-pool --uneven --sustained --strict-windows. Repeat with 26. Default pool stays 10. For rollback revert this commit and restart the API.

server/services/studentReads.js groups courses by class before applying the full existing ownership and elective predicates, and reuses scope keys. Enrollment, marks and server/middleware/auth.js user and session queries use the batch bound in server/utils/coalesce.js as their cursor batch size. No completed sessions or grades are cached. server/tests/teaching.test.js exercises simultaneous faculty saves in matching and different periods. Mixed-period write batching and transaction caps of 20 and 64 failed to deliver consistent latency and were discarded.

server/benchmark.mjs now reports per-minute misses and MongoDB data, index and collection totals. Both 12-minute runs exited 2, as intended for latency failures. The following values are milliseconds except counts and bytes.

| Pool | College | Clients | Dashboard p95 | Fees p95 | Marks p95 | Attendance p95 | Worst minute attendance p95 | Verified rows | Logical bytes |
|---|---|---|---|---|---|---|---|---|---|
| 16 | North | 350 | 739 | 494 | 539 | 1641 | 1777 | 1543680 | 680082953 |
| 16 | South | 150 | 690 | 483 | 540 | 1330 | 1428 | 688620 | 320823191 |
| 26 | North | 350 | 722 | 493 | 526 | 1623 | 1755 | 1538280 | 677324173 |
| 26 | South | 150 | 677 | 481 | 538 | 1284 | 1362 | 682080 | 318338521 |

No busy responses or transaction retries. At 16 and 26 connections respectively, API peak RSS was 220 and 222 MiB, pool wait p95 was 65 and 36 ms, event loop delay p95 was 85 and 105 ms. Neither run demonstrates a reliable improvement over the previous baseline. North attendance, marks and occasional fee windows remain open. Profile API CPU and event-loop stalls with a separate load generator before recommending a new pool size.

The two fixtures alone required about 1 GB combined. One [Atlas free cluster](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) cannot fit this workload. Include other databases and growth before approving even a smaller pilot. HTTP request counts do not measure MongoDB operations. Provider readiness and idle memory do not demonstrate sustained capacity. Require authenticated Atlas usage, a fresh verified backup, an approved staging capacity rehearsal and the existing release checklist before launch.

Verification passed for 123 Jest tests across 12 suites, 37 client tests, both ESLint checks, Vite production build and both disposable Chrome journeys. Hosted checks were limited to read-only monitoring and readiness.

## Repeated bearer checks after 1e36291

server/middleware/auth.js reuses verified JWT claims by token digest within one signing context for up to 30 seconds, bounded at 1024 entries. It checks token expiry and validity time on reuse. Session revocation, active user, institution and credential version remain live checks. No migration or environment changes. Revert this commit and restart to remove reuse. server/tests/auth.test.js warms tokens before revocation and checks the exact expiry boundary. All 124 server tests and lint on the changed middleware and tests passed.

Repeated the preceding 12-minute pool-16 command twice with unchanged thresholds. Both runs failed strict minute checks. First run verified 2,584,620 attendance rows with North/South p95 1447/1168 ms and worst minutes 1761/1581 ms. Repeat verified 2,176,380 rows with p95 1907/1479 ms and worst minutes 2456/1908 ms. Neither had busy responses or transaction retries. All aggregate targets passed once, but North attendance and both colleges' fees and marks missed on repeat. A separate 24 ms authentication batching experiment reduced throughput and was discarded. No reliable latency improvement established. Keep the release blocked pending profiling and repeatable tests on isolated hardware.

Read-only hosted capacity and backup connectivity checks succeeded. A fresh encrypted archive verified locally and matched its local sync-folder copy. Remote retention and a full isolated restore still require separate validation. No hosted load test or deployment.
