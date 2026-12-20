# Phase 11 · Campus services

Open **Campus services** at /campus. The disposable demo includes a library title, a twin room and a bus route. Existing installations start with an empty catalog. Office staff can add entries without resetting any data.

| Service | Catalog entry | Assignment | Closing action |
|---|---|---|---|
| Library | Title, author, edition and shelf | Numbered copy and due date | Return book |
| Hostel | Room, building and amenities | Bed and checkout date | Check out |
| Transport | Route, stops, departure times and vehicle | Seat and pass validity date | Release seat |

## Student workflow

Choose a service, search the catalog and request an available item. Track progress in the requests tab. Students can cancel pending requests and see only their own history. A pending request does not reserve capacity. The office can decline with an explanation. An overdue entry remains active until the office closes it.

## Office workflow

Admins and super admins can add, edit, archive or restore resources. Codes are unique within each service. Enter capacity from 1 to 1,000. Finish all open requests and allocations before editing or archiving. Closed records preserve the original description.

Use a student's active college email for a direct allocation or approve a pending request. Select the last valid date in India. The system assigns the lowest free number and checks capacity inside the same transaction. Office staff can extend a date or release the unit. Returning an item makes it available immediately.

One pending or active entry per library title is allowed per student. A student can have one pending or active room and one pending or active transport pass. Multiple different titles are allowed. Capacity is managed per catalog entry. Transport covers a recurring route, without per-trip bookings or GPS tracking. Late fines and accommodation charges are not generated automatically.

## API

GET /api/campus accepts kind (Library, Hostel, Transport), view (catalog, activity), page, size, sort, order, q and filter. All changes are recorded in the audit log.

| Method | Path | Operation |
|---|---|---|
| POST | /api/campus | Create an entry with kind, code, name, details and capacity |
| POST | /api/campus/:id/edit | Change name, details and capacity |
| POST | /api/campus/:id/archive | Toggle archived status |
| POST | /api/campus/:id/request | Request a resource |
| POST | /api/campus/:id/assign | Assign directly with email and due |
| POST | /api/campus/:id/cancel | Cancel own pending request |
| POST | /api/campus/:id/approve | Approve with due |
| POST | /api/campus/:id/decline | Decline with decision |
| POST | /api/campus/:id/renew | Extend due |
| POST | /api/campus/:id/close | Return or release the assigned unit |

Send version equal to the record's __v for every change except creation. Requests and direct assignments use the catalog ID. Cancel, approve, decline, renew and close use the activity ID. Refresh after a conflict.

## Verification

Run npm test in server and node --test tests/*.test.js plus npm run build in client. For a manual check, run the disposable demo as described in README.md. Request a room as a student, approve it as admin, then check the assigned bed and date as the student. No extra environment variables, paid services or migration scripts are required. Deploy the API before the client and refresh existing sessions.
