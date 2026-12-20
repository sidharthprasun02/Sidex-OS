# Phase 8 · Student workspace

Sign in as an enrolled student and open Overview. The dashboard uses the India calendar date and the student's current course selection. Today's recurring timetable is sorted by start time. Upcoming work shows the first four open deadlines without submissions. Open Assignments for the full list.

## Attendance

Select Forecast on Overview or Attendance. Enter the number of upcoming classes to attend and miss. Each input accepts 0 through 100. The estimate divides present plus planned attendance by held plus planned classes. Excused classes are excluded. The planner uses the unrounded ratio for threshold decisions. No records are changed. No prediction of future behavior is implied.

## My documents

Open /documents as a student. GET /api/documents derives the user from the authenticated session. It accepts no student identifier and returns private, non-cacheable data. The ID is available only with enrollment. It shows the current program, name, roll number, batch, semester, section and generation date.

Select a program and semester to export all corresponding courses, including pending results, as an image-based PDF. The program CGPA includes all graded semesters. The roll number shown is the current one. PDF pages and the PNG ID are generated in the browser. Both are personal copies without institutional signatures or verification. Use Marks & results for accessible text.

## Verification

Run the server tests with npm test in server. Run node --test tests/student.test.js in client. The export test uses a simulated canvas. For manual QA, open the downloaded files on desktop and mobile, check long names and multiple pages, and compare totals with Marks & results.

Release the server before the client and refresh the student session for the updated permissions. No database migration, new dependencies or environment variables are needed.
