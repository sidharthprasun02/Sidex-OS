# Phase 18 · Student support

Use the existing client and server setup. No new packages, API credentials or paid services are required. After upgrading both applications, sign in again to refresh permissions. Open Student support at /support.

| Role | Access |
| --- | --- |
| Student | Submit faculty ratings, open grievances, see own cases and replies |
| Faculty | Review assigned courses' attendance shortfalls and aggregate evaluations |
| HOD | View department overview, attendance and feedback, preview and publish department schedules |
| Admin | View college overview, attendance and feedback, respond to grievances |
| Super Admin | Admin access plus college-wide timetable generation |

## Support and privacy

Grievances move from Open to Reviewing to Resolved. Both transitions require a student-facing response. The current reply replaces the previous one. Status changes are audited. Students can have up to ten unresolved cases. The office can identify submitters. HOD and faculty accounts cannot open grievances.

Each student can submit one pair of ratings per course and instructor. The database retains the student reference to prevent duplicate submissions. Staff see averages only after three responses. Small-group averages may allow inferences. Restrict direct database and backup access accordingly. Ratings and grievances are included in the ERP backup scope.

## Interpreting the reports

The overview counts distinct students below the institution's attendance threshold. The attendance table contains one row for each affected student and course. Current enrollments only, with excused sessions excluded. The recovery column assumes the student attends every subsequent class. Two consecutive attended sessions take a student from 1 of 2 to 3 of 4, reaching 75%. Filter before exporting if there are more than 5,000 matching records.

In personal Insights and staff Performance, expand Trend estimate after at least five reviewed assignments. The local linear regression uses up to eight percentage scores in submission order and bounds the next estimate to 0–100. The average distance shown describes historical fit. It does not establish forecast accuracy. Use the trend for study guidance only. The original three-score average is displayed separately.

## Timetable planning

Enter up to 12 room names and a weekly target of one to five periods per course. The generator counts existing weekly periods and proposes additional one-hour slots Monday through Friday, 09:00–12:00 and 13:00–16:00 IST. It checks rooms, faculty and sections, preserving existing bookings. It adds at most one meeting per course each day.

Review the preview and publish explicitly. The server recalculates inside a transaction and rejects changed or incomplete proposals. The greedy algorithm may miss feasible arrangements. It handles up to 100 courses per run. Check room suitability, staff availability and teaching limits before publishing. Adjust individual slots in Timetable.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | /api/support/summary | Scoped dashboard counts |
| GET | /api/support?view=attendance | Attendance recovery list, with optional report=all |
| GET | /api/support?view=feedback | Eligible courses or rating summaries |
| GET | /api/support?view=cases | Grievance list |
| POST | /api/support/feedback | Submit clarity and support ratings from 1 to 5 |
| POST | /api/support/cases | Open a grievance |
| PATCH | /api/support/cases/:id/review | Update stage with reply and current version |
| POST | /api/support/plan | Preview rooms and periods, then send the same inputs with confirm set to the preview digest |

Lists accept page, size, q, sort, order and filter. Test with separate role accounts on an isolated database before publishing a timetable or collecting real feedback.
