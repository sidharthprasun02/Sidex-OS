# Examinations · Phases 9 and 35.3

Open **Examinations** in the portal. The timetable supports search, sorting, status filters and pagination. Calendar downloads use IST converted to UTC. Reimport an event after schedule changes.

## Workflow

1. Office staff or a department HOD selects **Schedule exam**. Choose a course with enrolled students, enter the date, times, room and capacity, then save. The system checks other exams for overlapping students, room or instructor. Adjacent slots are allowed. Seat numbers follow roll number order. Each course offering supports one regular exam and subsequent supplementary sittings with one room and up to 2,000 candidates per sitting. Ordinary weekly classes are separate.
2. Confirm the seat list in **Open register**. Editing a scheduled exam refreshes seats from current enrollment. Subsequent enrollment changes do not automatically change a saved roster. A scheduled exam without marks may be cancelled. Students see their own seats and can download individual PDF admit cards.
3. Scheduling moves existing course scores into the private register. Courses without exams keep the original marks workflow. Faculty enter internal and external scores using the saved course split. The default is 30 and 70. Once every candidate has both scores, the assigned teacher may submit on or after the exam date.
4. The HOD reviews the department's submitted results, returns them for corrections or approves them. The office can withhold individual results before publishing, publish the approved register and change holds later. Held or unpublished grades are excluded from student results, pass rates and GPA. Previously downloaded copies cannot be revoked.
5. Students may request one revaluation per published, released result. The HOD enters final scores and a decision. A decision updates released scores immediately. The original total is retained for staff.
6. Authorized staff can download a complete CSV register, including private marks and review status. Treat the report as confidential. Super admins have all staff actions. Accountants have no exam access.

## Phase 35.3 controls

- **Schedule exam** uses institution exam types and grading rules. Optionally set an internal maximum from 1 to 99. The external maximum is the remainder of 100. Existing scores lock the split. Supplementary attempts inherit it.
- Enable the attendance check to require every enrolled candidate to meet the configured minimum at seating time. Missing eligible sessions or low attendance block saving the entire roster. Correct the register and retry. Excused sessions are excluded. The check is optional and does not run retroactively.
- HODs can add moderation notes when approving results or returning marks to faculty. The register retains the staff review history.
- **Schedule publication** accepts India time. The server stores UTC and releases due results transactionally on the next authenticated academic GET, including after a Render cold start. Refresh the page to see updated results. No background worker is required. To cancel a pending release, clear its time and confirm. **Publish results** releases immediately. Holds stay private.
- **Register backlog** applies to a released failing grade after any open revaluation has been resolved. Students may withdraw before seating. In the published register, select **Schedule supplementary** for the registered candidates. Schedule it after the original exam date. Cancelling an ungraded supplementary exam returns its candidates to the waiting list.
- Each sitting has its own exam register, seating sheet, invigilation assignment and admit card. A supplementary draft does not replace the published course mark. Each released attempt remains in Examinations. The latest released result counts once toward the semester grade card, SGPA and CGPA in Documents. After seating, review and hold changes apply to the new attempt. A failed supplementary attempt can be registered again.

## API

All paths below use /api. Every change checks the exam version, runs inside the existing registry transaction and creates an audit entry. Refresh after a stale update.

| Method | Path | Purpose |
|---|---|---|
| GET | /exams | Scoped timetable with page, size, q, sort, order and filter |
| GET | /exams?exam=ID | Staff roster with filters for incomplete scores, holds and requests |
| GET | /exams/:id/report | Full staff report data for CSV |
| POST | /exams | Schedule with null version or edit by course and version. Use source for the previous exam ID and supplement for the sitting ID when editing a retake |
| POST | /exams/:id/release | Schedule with a UTC publishAt timestamp or cancel with null |
| POST | /exams/:id/backlog or /exams/:id/withdraw | Student registration for a failed attempt |
| GET | /exams/:id/seating | Seat list for authorized staff and the assigned invigilator |
| POST | /exams/:id/cancel | Remove ungraded schedule |
| POST | /exams/:id/score | Save candidate marks |
| POST | /exams/:id/submit | Lock completed marks |
| POST | /exams/:id/approve or /exams/:id/return | HOD review |
| POST | /exams/:id/publish or /exams/:id/hold | Office release controls |
| POST | /exams/:id/request or /exams/:id/resolve | Student revaluation and HOD decision |

## Verification and deployment

Run npm test in server, then node --test tests/*.test.js and npm run build in client. Verify PDF appearance and calendar import in a browser with a test cohort. Deploy the server before the client and refresh sessions. No new environment variables or separate migration are required. Mongoose initializes the exam collection and indexes. Keep the updated server in place while any marks are withheld because earlier server versions ignore that flag.
