# Phase 20 · Institution

This local build includes Phases 18 and 19. No additional dependencies or environment settings are required. Launch both applications with the existing setup, sign in again to refresh permissions, then choose Institution in the sidebar. Use an isolated database for rehearsals.

## Access

| Role | Capabilities |
| --- | --- |
| Super admin | Office functions, all staff leave reviews except self, payroll preparation, release and payment recording |
| Admin | Executive summary without payroll amounts, asset custody, events and rosters, alumni moderation, faculty and HOD leave reviews |
| Accountant | Payroll preparation, draft corrections and payment recording |
| HOD | Department faculty leave review |
| Faculty | Personal payslips and leave |
| Student | Submit or hide an alumni profile |

Staff includes super admins, admins, accountants, HODs and faculty. All staff can view their own released payslips and request leave. Staff and students may register for events and browse approved profiles. Parents have no Institution access.

## Operating guide

1. **Payroll** — Prepare one draft per active employee and month. Enter basic pay, allowances and deductions in INR. Values are stored in paise and net pay is calculated on the server. Edit before release. Only a super admin can release the payslip. After an external payment, record its reference manually. Release and payment confirmation both prohibit acting on your own pay. Another super admin is required for a super admin's release. Released amounts are locked. The system does not transfer money, calculate statutory deductions or file taxes.
2. **Staff leave** — Submit inclusive dates and a short reason. Avoid sensitive details. Pending or approved dates block overlapping requests. Employees can cancel pending requests. A reviewer must include a reply. Leave is independent of student attendance, payroll and timetable scheduling.
3. **Assets** — Register an asset tag, location and cost. Assign an available item by employee email. Record its return before service or retirement. Retirement is final. The executive summary excludes retired items. Cost represents purchase cost without depreciation.
4. **Events** — Publish a future start time in IST, venue and capacity. A venue cannot have two scheduled events starting at exactly the same time. Duration and other overlaps require staff review. Registration and withdrawal close at the start. Only organizers can download the names and email addresses of registrants. If the event changed, refresh before trying again.
5. **Alumni** — Graduates use their existing active student accounts. They choose to share a graduation year, headline and biography. Office staff verify the claim against college records before publishing. The directory excludes emails and hides inactive accounts. Members can hide and resubmit. This release has no separate alumni login.
6. **Executive overview** — Download a CSV snapshot. Fee figures span all invoices. Employee and student counts include active accounts only. Event figures cover scheduled events dated today or later. Only super admins see the current pay month's paid payroll total here. Protect exported files and backups as confidential institutional records.

## API

All endpoints require authentication and the matching permission. Lists use GET /api/institution with view, page, size, q, sort, order and filter. Views are payroll, payslips, leave, review, assets, events, alumni, moderate and profile.

| Resource | Methods under /api/institution |
| --- | --- |
| Payroll | POST /payroll and PATCH /payroll/:id/edit, /release or /paid |
| Staff leave | POST /leave and PATCH /leave/:id/cancel or /decide |
| Assets | POST /assets and PATCH /assets/:id/assign, /return, /service or /retire |
| Events | POST /events, PATCH /events/:id/join, /withdraw or /cancel and GET /events/:id/roster |
| Alumni | POST /profile and PATCH /profile/:id/hide or /moderate |
| Executive report | GET /report |

PATCH requests include the current record version. Mutations and audit entries share the existing transaction. Event rosters are rate limited. New collections use the ERP backup prefix. No scheduled backup is activated by this release.
