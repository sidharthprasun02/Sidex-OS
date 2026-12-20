# Phase 24 · Examination duties and results

## Schedule a duty

In Examinations, a scheduler can enter one active faculty email from the course department when creating or editing a scheduled exam. Clear the field to remove the assignment. Existing schedules can remain unassigned. Saving rebuilds seats from enrollment in roll number order.

The scheduler checks other exams on the same date for overlapping rooms, candidates, course teachers and invigilators. Adjacent exams can share a staff member. Conflicts with ordinary classes, leave and travel time are outside this check.

## Faculty

Select **My invigilation duties** in Examinations. The list includes assigned exams in the Scheduled phase. Use the calendar action or download a seating sheet for signatures. Upcoming duties also appear in the inbox within three days. The scheduling time zone is IST.

The seating CSV includes course, exam, date, time, room, seat, roll number, candidate name and a blank signature column. Handle downloaded files as student records. A duty alone grants no access to marks or revaluation notes. Removing the assignment or submitting results ends duty access. Existing course permissions continue to apply.

## Results

Open a course register to see the number graded, incomplete count, pass rate, average, highest total and grade distribution. All completed scores, including withheld results, contribute to these staff statistics. Search and pagination affect only the candidate table. A passing grade has positive grade points.

Students retain their existing admit card and published result workflows. Revaluation requests go to the authorized reviewer, who records a decision and confirms the marks.

## API

- POST /api/exams accepts an optional invigilatorEmail. Null clears it and omission preserves an existing assignment.
- GET /api/exams?filter=Duties lists the signed-in faculty member's scheduled duties.
- GET /api/exams/:id/seating returns the seating data for authorized course staff or the assigned invigilator.
- GET /api/exams?exam=:id includes full-register stats for authorized course staff.

No new environment variables or paid services are required. Deploy the backend before the client.
