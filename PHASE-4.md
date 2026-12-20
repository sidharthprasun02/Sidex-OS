# Sidex OS · Phase 4

Use Node 22.16+ and the client and server directories. In server run `npm ci` followed by `npm run demo`. Keep the terminal open for the temporary passwords. In a second terminal run `npm ci` and `npm run dev` in client. Open http://127.0.0.1:5174. The default demo API is http://127.0.0.1:4100/api. Set VITE_API_URL to match if you override DEMO_PORT. Run `npm test` in server to check a disposable replica set.

## Try the demo

1. Sign in as faculty and open Assignments. Review the Iteration response, assign a score out of 10 and give feedback. Create an assignment or a course announcement.
2. As student, read that review and submit a text answer for Testing functions. A student can submit once through the end of the due date in India. Grades are independent of semester exam marks.
3. As accountant, open Fees and record the outstanding ₹7,500 on the sample semester invoice using a unique payment reference. Open Receipts to print the payment history. Create itemized invoices with the student's email and a distinct fee title per term.
4. As admin, filter the audit log by area and review the dashboard. HOD access is department-specific. Faculty access follows course allocation. Students see their own work and fees. Administrators see notices across audiences for moderation.

## API additions

Authenticated reads support page, size, q, sort, order and filter. Amounts use integer paise. Dates use YYYY-MM-DD. All writes require JSON and the configured client origin.

- GET and POST /api/fees, POST /api/fees/:id/payments, DELETE /api/fees/:id for unpaid invoices only.
- GET and POST /api/notices, DELETE /api/notices/:id. Authors may withdraw their notices. Office and super admins moderate all notices.
- GET and POST /api/assignments, DELETE /api/assignments/:id before submissions, POST /api/assignments/:id/submit.
- GET /api/submissions?assignment=ID and PATCH /api/submissions/:id/review with score, feedback and version.
- GET /api/audit for admin review. Registry, timetable, marks, attendance and Phase 4 changes log in the same transaction. Authentication and seed events are excluded. Bulk changes record the target and row count.
- GET /api/dashboard includes scoped counts, attendance by class date, pass rate across completed marks and monthly collections where permitted.

## Deployment notes

Use DEPLOYMENT.md. Existing users need a fresh session to see permission changes. No manual migration or demo seeding is required. The sample data lives only in the disposable demo. The production faculty and student need a matching course and enrollment for coursework. Review fees and notices before posting. This version records manual payments and text submissions. Future improvements include payment reversals, reusable cohort billing plans and assignment attachments.
