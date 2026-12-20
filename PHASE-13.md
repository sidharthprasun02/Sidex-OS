# Phase 13 · Placements and internships

Open **Careers** at /careers. A placement office uses Admin or Super Admin access. Students have personal application access. The portal does not create external recruiter accounts or send applications to employers.

## Office workflow

1. In Companies, register an employer with its industry and recruiter email. Contact email is visible only to office staff. Use Edit for corrections. Close current openings before archiving a company.
2. Select Post opportunity. Choose Placement or Internship and enter the title, work location, compensation and pay period, minimum semester, duration and requirements, and the final application date. The deadline is inclusive in India.
3. Open Applications and filter by type or status. Search by company, job title, location, student name, email or roll number. Review the statement and optional external portfolio. Treat external links as untrusted.
4. Record a shortlist or rejection. Schedule an interview with a date and instructions including time and location. Record the offer or rejection. All notes are shared with the student.
5. After the student accepts, record the actual joining date and, when appropriate, completion. The history retains each step. Closing an opening stops new submissions and leaves existing applications available. Reopening requires a later deadline.

## Student workflow

Browse Opportunities. Eligibility uses current enrollment and minimum semester only. Each opening accepts one application per student. Provide a statement and optionally an HTTPS portfolio or résumé link. No file storage is required. Check Applications for updates. Students may withdraw before an offer or accept or decline an offer. An application cannot be resubmitted after withdrawal.

## API

| Method | Endpoint | Access |
|---|---|---|
| GET | /api/careers?view=companies | Office only |
| GET | /api/careers?view=openings | Office and students |
| GET | /api/careers?view=applications | Office or student's own records |
| POST | /api/careers | Register company |
| POST | /api/careers/:id/edit or /archive | Update company or toggle archive |
| POST | /api/careers/:id/post | Publish opening for company |
| POST | /api/careers/:id/close or /extend | Manage application deadline |
| POST | /api/careers/:id/apply | Student submits an application |
| POST | /api/careers/:id/review | Office records a permitted next step |
| POST | /api/careers/:id/respond | Student responds to their own application |

Lists accept page, size, q, filter, sort and order. Openings and applications also accept kind. For operations on existing records, send version equal to the record's __v. Changes use the registry transaction and audit log.

## Verification and rollout

Run npm run demo in server and npm run dev in client. The disposable database contains a first-semester internship and a sixth-semester placement. Use the printed demo accounts to test both sides of the workflow.

Run npm test in server, node --test tests/*.test.js and npm run build in client. Deploy the API first and refresh sessions after deploying the frontend. No new external service, credentials or migration script is required. Real installations start with an empty company directory.
