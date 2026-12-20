# Phase 14 · Performance analytics

Students can open My performance at /insights and select a current course. Faculty, HODs and office staff use Performance at /performance. Faculty see assigned courses and HODs see their own department. The office can review all current rosters. Parent permissions are unchanged.

## Reading the report

- Attendance divides present records by present plus absent records across the selected roster. Excused sessions are excluded. The chart shows the last twelve recorded dates, with individual periods counted separately.
- Exam median, mean, pass rate and grade distribution use released, completed results. Held and unpublished marks appear as pending. Use Examinations to review unpublished marks.
- Missing work includes all unsubmitted assignments. Overdue work only counts missing assignments whose final submission date has passed in India.
- Coursework divides earned points by possible points across reviewed submissions. Zero scores count. Unreviewed work is excluded.
- The next assignment estimate takes the mean of the latest three reviewed assignment percentages in submission order, giving each equal weight. After six reviews, change compares the two most recent groups of three in percentage points. Declining scores means the rounded change is negative. A dash indicates insufficient history.

This moving average is a planning aid. It has no calibrated confidence interval and does not predict exam grades or affect academic decisions. Class summaries always describe the whole current roster. Search and filters narrow the table and exported rows.

## Downloads

Use Download CSV for spreadsheet analysis or Download PDF for a printable copy. Staff exports include all matching students across pages. The class context at the top of the PDF remains unfiltered. Personal reports contain only the signed-in student's data. PDFs use raster pages. Use CSV for selectable text. Keep reports private.

## API and checks

- GET /api/insights?course=ID returns the signed-in student's current course summary.
- GET /api/performance?course=ID returns the staff report with search, sort, filter and pagination. Adding report=all returns all matching rows for export within the same authorization scope.

No new credentials or database migration are required. Deploy the server before the client. Run npm test in server, then node --test tests/*.test.js and npm run build in client. The disposable demo's CS101 course includes six reviewed submissions, one overdue exercise and an unreviewed submission. The expected estimate is 80% with a change of +20 percentage points.
