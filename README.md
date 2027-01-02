![Sidex OS](client/public/sidex-os.png)

# Sidex OS

Sidex OS helps colleges manage classes, exams, fees and campus services.
Sidharth Prasun (@sidharthprasun02) maintains the project.
[Open Sidex OS](https://sidex-os-erp.vercel.app) · [Project history and credits](CREDITS.md)

## How the seven roles work

| Role | Typical workflow |
| --- | --- |
| Super Admin | Configure the institution, create privileged accounts, review audit events and revoke sessions. |
| Office Admin | Register a batch, enroll students, assign subjects and manage office requests. |
| HOD | Review department workload and arrange cover when a lecturer is on leave. |
| Faculty | Select an assigned class, record attendance, review submissions and enter marks. |
| Student | Check the agenda, submit coursework, review results and download receipts. |
| Accountant | Record payments, reconcile references and handle corrections. |
| Parent | Open the family portal to review linked students. An unlinked account has no student records. |

## Feature guide

### Course library

Open **Assignments → Course library → Select a course**. Faculty can publish
lecture notes with an optional HTTPS resource link. Choose zero questions for
a reading or add up to five three-option questions with answer explanations.
Review carefully before publishing. Published lessons are fixed and lock the
course against deletion or a change of cohort.

Students can mark readings complete or submit one quiz attempt. Reopen a
completed quiz to compare answers with the instructor's explanations.
Progress counts completed readings and submitted quizzes equally. Faculty see
completion counts and average scores among students who attempted each quiz.
Practice scores do not change exam marks.

### Assignment lifecycle

Faculty can set an opening date and a deadline inclusive through the end of the day in India. Late submissions require explicit opt-in. Use **View submissions → Manage exemption** with the enrolled student's email to excuse or restore an unsubmitted task. A rubric supports up to 12 criteria whose points must equal the assignment maximum. Without a rubric, enter one overall score.

Students can filter by Upcoming, Pending, Submitted, Overdue, Late submitted, Evaluated, Resubmission required or Exempted. Use **View work** to submit, check feedback, download previous answers or request re-evaluation with a reason. A re-evaluation keeps the current score until faculty review it. A revision request returns the work for another attempt. Extend a closed deadline first if late work is disabled. Submission history stores up to 25 changes per answer.

Each assignment or answer can include one UTF-8 plain text upload (.txt, 16 KiB maximum). Files are stored with the record in MongoDB and downloaded as plain text through the signed-in interface. Use simple filenames up to 80 characters. Other formats can be shared by link.

Assignments and answers accept a shared HTTPS file link. Set access at the
file provider for the intended recipients. Sidex OS does not copy the file
or change its sharing permissions.

### Other workflows

| Area | How it works |
| --- | --- |
| Admissions and enrollment | Staff create departments and programs, preview a CSV import, then enroll students by batch, semester and section. Promotion preserves previous academic records. |
| Timetable and cover | Weekly periods feed the lecture register. Approved leave exposes uncovered classes. The system checks substitutes against teaching periods, exams and other bookings. |
| Attendance | Faculty select a date and period, fill unmarked rows and correct individual entries. Students see subject percentages and warnings below 75%. |
| Assignments | Faculty set deadlines and review student submissions. Extending a deadline can reopen work. Assignment scores remain separate from exam marks. |
| Exams and results | Staff schedule exams, allocate seating and duties, enter internal and external marks and publish results. Students can check results and request revaluation. |
| Performance | Teachers compare attendance, coursework completion and result trends. Only missed deadlines count as missing work. Open and exempt work are reported separately. |
| Fees | Staff issue invoices, record payments with references and review scholarship applications. Approved corrections preserve the original receipt. Bank transfers and refunds happen separately. |
| Hostel and transport | Students request a bed or route and pickup stop. Transfers keep the current allocation until approval. Staff recheck capacity before assigning a place. Pickup times are scheduled. |
| Library | Students reserve titles. Staff manage lending and returns against the catalogue. |
| Communication | Staff target notices to audiences. Users check their inbox and opt into supported alerts. Email and browser push depend on deployment configuration. |
| Student support | Students submit requests and follow their status. Staff handle support cases, document requests and verification. |
| Placements | Staff publish openings and manage applications, interviews and offers. Students follow progress without access to private recruiter contacts. |
| Institutional operations | Staff manage leave, assets, events and alumni records. Authorized users review reports and export occupancy data. |
| Account security | Users change temporary passwords on first login. The API checks roles and record ownership. Administrators can revoke sessions and review logged changes. |

For a practical demo, use the disposable installation below. Mark one student absent,
sign in as that student to check the subject percentage, then correct the mark
as faculty and refresh the student's view. Avoid using real records for demonstrations.

## Documentation

[Phase 30 role checks and mobile layout](PHASE-30.md)

[Phase 29 session security and backup verification](PHASE-29.md)

[Phase 28 fee corrections and reconciliation](PHASE-28.md)

[Phase 27 hostel and transport](PHASE-27.md)

[Phase 26 library reservations and circulation](PHASE-26.md)

[Phase 25 faculty cover and lecture register](PHASE-25.md)

[Phase 24 examination duties and results](PHASE-24.md)

[Phase 23 placements, interviews and offers](PHASE-23.md)

[Phase 22 inbox and email reminders](PHASE-22.md)

[Phase 21 navigation, accessibility and mobile layouts](PHASE-21.md)

[Phase 20 staff, assets, events, alumni and institutional reporting](PHASE-20.md)

[Phase 19 admissions, scholarships, digital certificates and campus passes](PHASE-19.md)

[Phase 18 student support, evaluations and timetable planning](PHASE-18.md)

[Phase 17 academic desk, QR check-in, leave and workload reports](PHASE-17.md)

### Phase 36.2 · Fee structures and bulk invoicing

Admins, super admins and accountants can open **Fees → Fee structures → New structure**. Enter an existing program code, batch year and semester. Enter tuition, hostel, transport, examination, library fine and security deposit amounts in INR as applicable. These are fixed charges per selected student. Library fines and residence or transport charges require staff selection and do not import automatically from Campus. Create separate structures for groups with different charges.

1. Choose one to twelve strictly increasing due dates. The server splits each category in paise and distributes rounding remainders so the combined instalments differ by at most one paisa before credits. Each category must include at least one paisa per instalment.
2. Save the structure. This creates no invoices. Use a new title for a revised structure. Existing structures are read-only to preserve billing history.
3. Choose **Review and issue**, optionally enter a section and preview up to 200 enrolled students. Select the applicable active students. Already billed students are excluded from selection.
4. Enter concessions and scholarship credits per student with a reason visible on the receipt. Concessions lower the billed amount. Scholarships reduce the balance. Both apply to the earliest instalments first. Later scholarship applications remain available against unpaid balances.
5. Confirm the invoice count and outstanding amount. The server rechecks the roster and issues all selected instalments in one transaction. Refresh the preview if enrolment or billing changed. Issued plan invoices cannot be deleted.
6. If configured, use **Apply late fee** on an overdue invoice with a positive balance. Confirm the one-time charge per instalment. The system never collects money automatically.

The API supports GET and POST /api/fees/plans, POST /api/fees/plans/preview, POST /api/fees/plans/issue and POST /api/fees/:id/late-fee. Amounts use integer paise. Bulk issue requires the revision from the preview. No external payment service is required.

### Phase 36.1 · Finance dashboard

Admins, super admins and accountants can open **Fees → Finance dashboard**. The summary shows all-time billing, net collections, outstanding and overdue balances, scholarship credits, recorded refunds, other corrections and net collections for today and this month. Select a report to inspect posting days or months, departments, payment methods, invoice due months and aging buckets. Filters and CSV downloads apply to the selected breakdown. The summary remains institution-wide.

Posting dates use India time. Approved reversals reduce collections on the approval date against the original receipt's method and invoice department. Select **Refund already paid externally** only to record a completed external refund. The dashboard includes it in reversals exactly once. An independent reviewer must approve the record. No money moves through this action. Demo transactions count in the ledger. New demo receipts have a separate Demo label.

New invoices save the student's department name when issued. Older invoices missing that snapshot appear as Unassigned. Older receipts without a method appear as Unspecified. Original records are preserved. GET /api/fees/report returns amounts in integer paise.

### Phase 35.4 · Digital student identity

Students can open **My documents** or **Academic desk → ID & check-in**. The card uses the institution name and logo, enrollment roll number, department, program, batch, semester and section. The downloadable PNG is a personal copy. Verify current status online using a fresh code.

**Admin and Super Admin** can open **Academic desk → Verify ID → Issue or revoke a student ID**. Match the student's email and roll number, choose inclusive validity dates in India time and optionally select a JPEG or PNG up to 4 MB. Check the cropped portrait before saving. Only the resized PNG is stored in MongoDB. Leaving the portrait untouched retains it for the current enrollment. A decision invalidates outstanding student codes. Without an office decision the enrollment term supplies validity dates. An active enrollment without a term gets a daily temporary card. Revocation blocks verification until the office restores access.

**Verification** uses a two-minute random token in the URL fragment. No personal fields are encoded. The server stores the digest and checks the account, enrollment, validity and staff scope. Codes also expire at the change of date in India. HODs and faculty can check general IDs within their department. Office staff handle the other purposes.

- **Library identification** displays the number of active library loans. Borrowing and returns stay in Campus services.
- **Campus entry** records one office-confirmed entry per code in the audit log under desk. This is a software entry log without physical gate integration.
- **Event registration** binds the code to the event selected by the student. Staff confirm the event after checking the identity. The server checks capacity, event time, cancellation and duplicate registration again before updating the attendee list.

Use POST /api/desk/card with purpose ID, Library, Entry or Event and supply event for Event. POST /api/desk/verify accepts the token. POST /api/desk/identity/entry and /api/desk/identity/event consume a matching token transactionally. PATCH /api/desk/identity manages the official card. No new environment variables or external storage services are needed.

[Phase 16 mobile installation, offline exams and campus alerts](PHASE-16.md)

[Phase 15 checks, encrypted backups and recovery](PHASE-15.md)

[Open the portal](https://sidex-os-erp.vercel.app/) · [Check API health](https://sidex-os-erp.vercel.app/health) · [Deployment guide](DEPLOYMENT.md)

College ERP built with React 18, Vite, Tailwind, React Router, React Hook Form, Zod, Axios, Lucide and Recharts. The Express API uses Mongoose and a MongoDB replica set. The active applications are **client/** and **server/**. The older frontend/ and backend/ directories are archived prototypes.

## Performance analytics

See [Phase 14](PHASE-14.md) for attendance trends, coursework estimates, protected class reports and student downloads.

## Placements and internships

See [Phase 13](PHASE-13.md) for registering employers, publishing opportunities, reviewing applications and tracking offers, joining dates and completion.

## Family portal and announcements

See [Phase 12](PHASE-12.md) for parent access, important notices, expiration dates and optional email alerts.

## Campus services

See [Phase 11](PHASE-11.md) for the library catalog, hostel rooms, transport routes, requests, approvals and returns.

## Student finance

See [Phase 10](PHASE-10.md) for reporting transfers, scholarship applications, staff verification, monthly reports and simulated checkout in the disposable demo.

## Examination management

See [Examinations](PHASE-9.md) for seating, eligibility, invigilation, moderation, timed publication, revaluation and supplementary attempts. Scheduling a regular exam makes course marks private until publication. Supplementary drafts leave the earlier published grade available.

## Student workspace

Students can plan attendance, see today's timetable and upcoming work, and download their own semester marksheets and digital ID. See [Phase 8](PHASE-8.md) for calculations and verification.

## University demo with two colleges

After installing the locked dependencies in client and server, run `node demo.mjs` from the repository root. Use `node demo.mjs --test` for a disposable Chrome test. See the [implementation matrix and setup](docs/implementation-status.md), [base permissions by role](docs/permission-matrix.md), [upgrade runbook](docs/upgrade-runbook.md) and [release gates](docs/release-checklist.md). Use synthetic records only.

The API exposes `/live` for process checks and `/ready` or `/health` for database readiness. Use the response header `X-Request-ID` when investigating a failed request. Review the [managed capacity settings](docs/upgrade-runbook.md#managed-capacity-and-service-diagnostics) before enabling multi-tenant provisioning.

## Local demo

Install Node 22.16+ with npm. In two terminals at the repository root run the following commands.

```sh
cd server
npm ci
npm run demo
```

```sh
cd client
npm ci
npm run dev
```

Open http://127.0.0.1:5174. The demo API listens on port 4100. If overriding DEMO_PORT, match VITE_API_URL in client/.env.development.local, including /api. The first launch downloads a MongoDB binary and creates a temporary replica set. Passwords appear once in the server terminal. Most accounts require a password change. Stopping the demo discards the database. See [sample workflows](PHASE-4.md).

## Persistent installation

Copy each .env.example to .env in its own directory. Keep these files private.

| Variable | Location | Value |
|---|---|---|
| MONGODB_URI | server | Atlas driver URI including the database name, or a local replica set URI |
| JWT_SECRET | server | Private random string of at least 32 characters |
| CLIENT_ORIGIN | server | Exact frontend origin without a trailing slash, HTTPS in production |
| NODE_ENV | server | development locally, production on Render |
| PORT | server | 4100 locally, assigned by Render |
| VITE_API_URL | client | Public API base ending in /api, provided at build time |

Run `npm run bootstrap -- you@example.edu` once from server in a private local terminal with access to the empty database. Change the generated password on first use. For a development database only, `npm run seed` creates sample users and the catalog. Run `npm start` in server and `npm run dev` in client. Use the same loopback hostname throughout local development.

## Deploy

1. Create an Atlas M0 replica set and a database user with readWrite on campus_os. Allow only the required Render outbound ranges and any temporary setup IP. Remove setup access afterwards.
2. Create the Render free web service using render.yaml or select server as the root, `npm ci --omit=dev` as build and `npm start` as start command. Set the server variables above and /health as the health check. If the Vercel domain is pending, use a closed temporary origin such as https://pending.invalid.
3. Import the repository on Vercel, choose client, Vite, `npm run build`, dist and the Render URL with /api as VITE_API_URL. Update Render CLIENT_ORIGIN to the exact stable Vercel origin and redeploy. Check that /health returns ready and the portal opens after a refresh. See [deployment details](DEPLOYMENT.md).
4. For updates, check the same Git SHA on both hosts. Render services connected through a public repository URL may need a manual deploy. Check plan eligibility before institutional use. A sleeping service can delay first access. No keep-alive service is required.

Access tokens stay in memory for 15 minutes. Refresh uses a seven-day HTTP-only cookie with Secure and SameSite=None in production. Cross-site cookie blocking may require a new login. For recovery, request a reset in the portal. After identity verification, an operator with database access can run `node seed/reset.js you@example.edu` in server within an hour and privately deliver the 15-minute link. Set RESEND_API_KEY and MAIL_FROM for automatic recovery emails. Set MAIL_TEST_TO to restrict recovery to one mailbox and disable bulk notifications. Remove it only after verifying the sending domain. For a student who requested recovery within the past hour, a Super Admin can verify their identity and POST email and currentPassword (the admin password) to /api/users/student/recovery. Deliver the returned single-use token privately as a /reset-password#TOKEN link. This action is audited.

## Permissions

| Role | Registry | Teaching | Assignments and notices | Fees | Audit |
|---|---|---|---|---|---|
| Super Admin | Manage including staff and HODs | Manage | Manage | Manage | Read |
| Office Admin | Manage students, faculty and catalog | Read | Read coursework, manage notices | Manage | Read |
| HOD | Department faculty and courses | Read department, schedule classes | Read coursework, publish department notices | — | — |
| Faculty | Assigned courses | Enter attendance and marks | Post and review assigned work, publish course notices | — | — |
| Student | Own enrollment | Own results and schedule | Submit once, read targeted notices | Own receipts | — |
| Accountant | — | — | Read targeted notices | Manage | — |

All roles can view their dashboard and profile. See [central permissions](server/config/permissions.js). Start by creating a department and program, assigning faculty and students, enrolling students and matching the course program, batch, semester and section. [Academic policy](PHASE-3.md) covers grade bands and attendance.

## API reference

### Teacher and academic office workflows

Faculty, HODs and administrators can open Performance for a current roster. The summary covers the whole class even when the table is filtered. Reviewed coursework is weighted by possible points. Progress measures completed work among non-exempt assignments with past deadlines. Until the first deadline passes there is no percentage. Open assignments never count as missed. Attendance uses the institution's configured minimum. In Attendance, clear search and filters to fill all unmarked rows for the selected date and period. This saves immediately after confirmation and never replaces an existing mark. Use the page controls to correct individual rows.

Faculty and super admins can extend a deadline, including reopening a closed assignment. Students have one current answer per task and can replace it when faculty request a revision. The overview shows the next five deadlines and pending review counts.

Office admins and super admins can create campus-wide sessions in Academic office. Use one non-overlapping range per teaching term. Session dates follow India time. The portal permits new enrollments for current and upcoming sessions. Access starts immediately. Create the program first, then select Import students. Paste tab-separated rows or choose a UTF-8 CSV with the following column order and optional header.

```csv
name,email,rollNumber
Anita Rao,anita@example.edu,CS001
```

Import up to 25 rows per request, one physical line per student, files up to 10 KB. The class uses one program code, batch year, semester and section. Review the roster before confirming. Creation is atomic. Deliver each temporary password privately and remove any downloaded copies. Previously registered students use Enrollment instead.

Promote class moves the entire verified roster (1–200 students) forward exactly one semester, immediately, into the current session. Check eligibility before confirming and create the destination courses first. Changes to the previewed roster invalidate confirmation. Session-linked enrollments must progress into a later session. Existing enrollment records without a session can be promoted once into the current one. Prior attendance and exam records stay on their original courses. Current class assignments and timetable follow the new enrollment. There is no automatic rollback or eligibility decision.

The Accounts sign-out action revokes sessions and pending reset links for managed users without disabling access. Use Disable to suspend the account. Confirmed changes appear in the audit log. The release adds collections and optional enrollment fields at startup. No seed or manual migration is needed.

| Method | Additional paths under /api |
|---|---|
| GET | /performance?course=ID, /terms |
| POST | /terms, /attendance/fill, /users/:id/revoke |
| POST | /administration/import, /administration/promote (preview first, then include the returned digest in confirm) |
| GET | /submissions/:id/history |
| POST | /submissions/:id/recheck, /assignments/:id/exemption |
| PATCH | /assignments/:id/deadline (previous and due dates) |

### Core endpoints

All application paths below start with /api. Send JSON and an exact allowed Origin for mutations. Authenticated requests use a bearer access token. Responses contain success and data or error.message.

| Method | Paths |
|---|---|
| POST | /auth/login, /auth/logout, /auth/refresh, /auth/change-password, /auth/forgot-password, /auth/reset-password |
| GET | /auth/me, /profile, /dashboard, /documents (student only), /settings, /audit |
| GET, POST | /users, /departments, /programs, /courses, /enrollments, /timetable, /attendance, /marks, /assignments, /notices, /fees |
| PATCH, DELETE | /users/:id, /departments/:id, /programs/:id, /courses/:id, /enrollments/:id, /timetable/:id |
| GET | /attendance/mine, /attendance/history, /marks/mine, /submissions?assignment=ID |
| POST | /users/:id/restore, /assignments/:id/submit, /fees/:id/payments |
| PATCH | /submissions/:id/review |
| DELETE | /notices/:id, /assignments/:id, /fees/:id |

Lists use page, size, q, sort, order and resource-specific filters. Amounts use integer paise. Deadlines use India time. Assignment scores remain separate from exam marks. Payments are manual and invoices with payments cannot be deleted. The audit log covers domain changes from this release onward.

## Checks and future work

Run `npm run lint` in each application, `npm test` in server and `npm run build` in client with VITE_API_URL set. Tests use a disposable database. Before using real student data, review dependency advisories, institutional privacy requirements, backup and recovery procedures and load limits. Future work includes assignment attachments and expanded browser regression coverage.

## Gmail delivery without a custom domain

Deploy server/mail/Code.gs as a standalone Apps Script web app executing as the sender. Check the fixed portal URL before deploying. Set MAIL_SECRET in script properties to a randomly generated 64-character hex string. In Render set the same MAIL_SECRET and the production /exec URL as MAIL_RELAY_URL. Grant MailApp sending permission and allow anonymous web requests so the server can submit signed messages. Do not commit the key or place it in browser code.

Set MAIL_TEST_TO to one real address during verification. Remove it only after confirming a recovery email reaches that inbox. The relay takes precedence over Resend. To revert to the Resend test configuration, restore MAIL_TEST_TO and remove both relay variables together.

Personal Google accounts have a daily recipient limit. The relay reserves the final ten recipients for password recovery. Notice and reminder delivery requires user opt-in and an awake backend. Delivery can be delayed when the free service sleeps or quota runs out. The relay only accepts signed fixed templates. It rejects stale requests and uses temporary cache entries to reduce duplicates. Do not rely on it for emergency broadcasts.

### Local concurrency checks

From server, run `node benchmark.mjs 30000 --mixed --strict` for one college or `node benchmark.mjs 15000 --mixed --two-colleges --strict` for two colleges sharing one API and pool. Both run 500 preconnected clients for at least one minute against disposable local data. The number is students per college. Use 1000 for a smaller development check. Exit code 2 means at least one latency target failed. See [implementation status](docs/implementation-status.md) for the measured scope and limitations.

### Measure API memory separately

Run these in server with dependencies installed. Each command starts a temporary local MongoDB replica and a separate loopback API. No hosted database or credentials are required.

```sh
node benchmark.mjs 30000 --mixed --isolated --bounded --service-pool --strict
node benchmark.mjs 15000 --mixed --two-colleges --isolated --bounded --service-pool --soak --strict
node benchmark.mjs 15000 --mixed --two-colleges --isolated --bounded --service-pool --extended --strict
```

- `--isolated` measures API RSS independently of the client driver and MongoDB. The 100 ms samples can miss short peaks. The API reports event-loop delay and pool checkout wait in milliseconds.
- `--bounded` applies the optional `npm run start:bounded` V8 settings to the API process. These set old space to 288 MiB and semi-space to 24 MiB. They do not cap the entire process. The normal start command is unchanged.
- `--service-pool` reads MONGO_POOL_SIZE from the shell, defaulting to 10 as in server.js. Both accept integers from 1 through 30. Set it only after checking headroom for every API and worker process. The historical benchmark default is 50. `--soak` extends the measured interval from one to three minutes. Use `--extended` instead for six minutes. Each operation reports request count and p95 by start minute in `perMinute`. The isolated API reports sampled RSS peaks in MiB in `minutePeaks`. These peaks are shared across institutions. The strict threshold is evaluated over the full interval.
- With 15000 students per college, add `--uneven` to either two-college saturation command to send 350 clients to North and 150 to South. Without it, each college gets 250 clients.
- Strict isolated runs fail with exit 2 if API RSS reaches 512 MiB or any operation misses its latency target. Compare measurements using the same process layout, pool size and duration. The load generator still competes for CPU on the same machine.

### Uneven traffic checks

From server, run these separately. Both use the same 70/30 client split and a single API process. Keep MONGO_POOL_SIZE unset for the default ten connections.

```sh
node benchmark.mjs 15000 --mixed --two-colleges --isolated --bounded --service-pool --uneven --sustained --strict
node benchmark.mjs 10000 --mixed --two-colleges --isolated --bounded --service-pool --uneven --endurance --strict
```

For mixed runs, replace `--strict` with `--strict-windows` to fail on any measured minute at or above its p95 target as well as aggregate failures. The final JSON lists windowMisses with college, path and one-based minute. For storage planning, take logicalBytes (data plus indexes) once per college, not once per path. Add control and other database usage separately. These local fixtures can exceed free cluster limits. Never direct the benchmark at a hosted database.

For the higher concurrency profile, set `MONGO_POOL_SIZE=16` in the benchmark shell and repeat the same commands. An earlier 12-minute run with 16 connections met every aggregate goal. Later runs missed attendance and marks targets. See the [capacity retest](docs/implementation-status.md#capacity-retest-after-7bcca02). The 10-connection run missed North attendance. The API and each worker have their own pool, so verify host connection limits before changing any deployment. The default remains 10. See [measured results](docs/implementation-status.md#extended-uneven-traffic-and-attendance-after-70f17d8).

The first command runs 350 North and 150 South clients for 12 minutes without pauses. It stays within the lifetime of the initial access tokens. The second runs 140 North and 60 South clients for two hours with real refreshes and 1.5 seconds between operations. Review each college separately. A passing aggregate p95 can hide a slow minute on the larger campus.

### Two-hour local endurance test

Run these separately from the server directory. The first command checks cookie rotation immediately. The second needs two hours plus setup and database verification time. Keep the machine awake and allow several GiB of temporary storage.

```sh
node benchmark.mjs 10000 --mixed --two-colleges --isolated --bounded --service-pool --renewal-smoke --strict
node benchmark.mjs 10000 --mixed --two-colleges --isolated --bounded --service-pool --endurance --strict
```

The endurance workload uses 100 clients and 10,000 synthetic students per institution. Each client waits 1.5 seconds between requests. The two colleges share one API and database pool. The smaller client count keeps the application refresh limiter in effect on the shared loopback address. Initial sessions use the existing fixture issuer. Subsequent renewals use the normal HTTP refresh route and verify cookie rotation, user and institution. Each simulated faculty account shares one in-flight refresh across its registers. Renewal time and think time are excluded from endpoint latency. The synthetic storage allowance is 4096 MiB per institution. There is no change to hosted quotas.

Progress lines report rotations and started registers every five minutes. Wait for the final response and persisted-row checks before interpreting the results. Every endpoint must have samples in every minute and every account must renew at least nine times. Use the separate 500-client commands to assess saturation.
