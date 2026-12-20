# Academic desk

Run npm ci in client to install the pinned QR renderer. Start both applications as described in README. Use a fresh login after upgrading so that the navigation reflects the new permissions. Open Academic desk at /desk.

| Role | Tasks |
| --- | --- |
| Student | Show a digital ID, check in, request leave and track personal decisions |
| Faculty | Issue codes for assigned classes, verify IDs within the department and view personal workload |
| HOD | Verify IDs, decide leave, set limits and export reports within the department |
| Admin | Verify IDs, review leave, manage workload limits and export college reports |
| Super Admin | Admin actions plus issuing class codes for any course |

## Test on two devices

1. Sign in as a student, open ID & check-in and choose Show my ID. Use the staff phone camera to open the link and press Verify ID. Compare the returned enrollment details with the student presenting the card. Verification confirms active enrollment only. It cannot establish the identity of the person holding the device.
2. Sign in as the assigned teacher. Open Class QR, choose a period from 1 to 16 and show the code. A student can scan it with the system camera or paste the link into Academic desk. Confirm with Mark me present. Reload the faculty register before taking further attendance.
3. Check the same code twice. Existing records, including absences and excused entries, require a staff correction. Codes last up to two minutes or the end of the current IST day. Generating a new code does not cancel an earlier one. Anyone enrolled with the link can check in remotely during that window. Confirm physical attendance in class.
4. Request up to 31 days of leave. Overlapping pending or approved dates are blocked. An HOD or administrator can make one final decision with an optional note. Approval does not change attendance. Avoid sensitive details in reasons and replies.
5. Check weekly teaching minutes against the timetable. Limits default to 18 hours and can be adjusted between 1 and 60. Exceeding a limit flags the report and does not block scheduling. Reassign courses through Courses and revise periods in Timetable.
6. Management exports include up to 5,000 filtered rows. Leave exports omit reasons and reviewer notes. Protect downloaded reports as student and employee records.

## Authenticated API

| Method | Path |
| --- | --- |
| GET | /api/desk?view=leave, load or courses with page, size, q, filter, sort and order |
| GET | /api/desk?view=load&report=all or equivalent leave report |
| POST | /api/desk/card, /api/desk/verify |
| POST | /api/desk/issue, /api/desk/checkin |
| POST | /api/desk/leave, /api/desk/capacity |
| PATCH | /api/desk/leave/:id/review |

The database stores scan token hashes in an expiring collection outside ERP archives. Leave and workload limits are included in future ERP backups. The QR image is generated locally. The link uses a URL fragment, and the app temporarily retains the code in session storage through sign-in.
