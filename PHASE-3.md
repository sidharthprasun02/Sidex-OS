# Sidex OS · Phase 3

Use Node 22.16 or newer. From a fresh extraction, open two terminals.

1. In server run `npm ci` then `npm run demo`. Keep it running. The first run downloads MongoDB. Copy the generated passwords from the terminal.
2. In client run `npm ci` then `npm run dev`. Open http://127.0.0.1:5174. The default API runs on port 4100. Match VITE_API_URL to the API port including /api if overridden.
3. Sign in as faculty, change your initial password and select an assigned course. Save attendance and marks. Sign in as the corresponding student to see the results. Use HOD to manage the department timetable.

The demo database disappears on shutdown. For persistence follow PHASE-1.md and PHASE-2.md with Atlas or another replica set. The persistent seed omits fictional grades. Run `npm test` in server for integration checks.

## Academic defaults

Review server/config/grading.js before institutional use. Attendance counts present sessions divided by present plus absent. Excused and unmarked sessions are excluded. Warnings start below 75%. Dates use India time, periods 1 through 16. Future attendance is blocked.

Saved marks are visible immediately. Internal marks range from 0 to 30 and external from 0 to 70, in whole numbers. Incomplete totals stay pending. Minimum totals for O, A+, A, B+, B, C and P are 90, 80, 70, 60, 50, 45 and 40 respectively, worth 10 through 4 points. Lower totals earn F and zero points. No separate component minimum applies. SGPA and CGPA weight completed courses by credits within semester and program respectively, including failures.

## Authenticated API

All paths start with /api. Faculty edit assigned courses and super admins edit all. Office admins and department heads have read access within their scope. Students access only their own records.

- GET /attendance takes course, date (YYYY-MM-DD) and period. GET /marks takes course.
- POST /attendance and POST /marks take the same fields in JSON plus rows (up to 50). Each row contains student ID in student, version (null for new), and either status or internal and external. Reload stale records before retrying.
- GET /attendance/mine and GET /marks/mine return student summaries. GET /attendance/history takes course.
- GET /timetable returns the scoped weekly schedule. HOD and super admin can POST /timetable with course, day (Monday 1 through Sunday 7), start and end (HH:mm IST), and room. PATCH /timetable/:id and DELETE /timetable/:id require version in the body. Room, instructor and class conflicts are blocked. Adjacent sessions are allowed.

Some reports process scoped records in API memory before pagination. Load-test with expected enrollment and move large reports to database aggregation before scaling.
