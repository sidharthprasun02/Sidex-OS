# Phase 25 · Faculty cover and lecture register

Open **Academic desk → Lectures** and choose any date in the Monday–Sunday week. Times use IST. The existing Workload tab shows recurring periods and teaching limits. The Lectures tab shows individual dates and who is teaching them.

## Faculty and leave

Submit staff leave through Institution. Once approved, affected lectures appear as Uncovered until someone available is assigned. Leave reasons stay in the leave workflow. Faculty see their own courses and substitute assignments. A substitute can record the topic once the period starts. Completion is final and separate from attendance, course ownership and marks.

## HOD and office

HODs manage their own department. Admins and super admins can manage all departments. Filter by Uncovered and assign a substitute using an active faculty email from the course department. Change or remove cover before the period ends. Approval of later leave can flag a previously covered period for reassignment.

Scheduling checks approved leave, regular teaching periods, substitute bookings and exams. Remove future cover before moving or deleting the underlying timetable period. The automatic timetable planner also avoids substitute conflicts.

## Reports

Search by department code, instructor, course, room or topic. The weekly completion percentage divides completed lectures by ended periods plus any already recorded in-progress lectures. This measures register completion only. A missing entry does not establish absence.

Export filtered CSV includes the course owner, assigned instructor and topic across all matching pages. Department totals CSV groups the filtered records by department and counts scheduled, completed, substitute and uncovered minutes. Completed substitute periods contribute to both completed and substitute time.

Unrecorded periods are derived from the current recurring timetable starting on its latest edit date. Completed records retain the original date, period and topic after timetable changes. Holidays and semester breaks are not automatically excluded.

## API

- GET /api/lectures requires date and accepts q, filter, sort, order, page, size and report=all.
- POST /api/lectures/cover accepts slot, date, version and email. Set email to null to remove cover.
- POST /api/lectures/complete accepts slot, date, version and topic. Use the register's version, including null for an unrecorded period.

The existing MongoDB connection stores lecture records. No additional service or environment variable is required.
