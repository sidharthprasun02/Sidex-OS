# Phase 26 · Library circulation

Open **Campus services → Library**. The existing catalogue, numbered copies, issue and return records are preserved.

## Students

Reserve an available title or join its waitlist. Loans & requests shows your position and whether a copy is ready. An inbox message appears when a copy is available for issue. Visit the library to collect it or cancel the pending request to release your place.

Choose **My library card** to display your campus student ID. The QR code expires after two minutes. Staff can verify it through Academic desk. Verification confirms student identity. Staff still need to issue the book.

## Library staff

Admins and super admins can add titles and set the number of copies. On shelf includes copies awaiting pickup. Available excludes copies reserved for earlier readers. Requests are ordered by creation time and then by record ID. Staff can issue any reservation covered by current stock. Direct loans can use only unreserved copies.

Reservations have no automatic expiry. Decline a stale request with a reason to release its place. Renewal is blocked for overdue loans and when waiting readers outnumber free copies. Returning a book releases its copy immediately.

Set an optional whole-rupee daily estimate per title, from ₹0 to ₹1,000. The default is ₹0. Existing loans retain a zero rate. The rate is saved when the loan starts. Late days start the day after the deadline in India and stop on return. The estimate does not generate an invoice or record a payment.

**Circulation report** summarizes current inventory, loans, pending reservations, cumulative returns and active overdue estimates. Its CSV contains totals only.

## API and deployment

- GET /api/campus?kind=Library&view=catalog supports On shelf and All loaned filters.
- GET /api/campus?kind=Library&view=activity includes reservation position, readiness and overdue estimates.
- GET /api/campus/library/report requires campus management permission.
- POST /api/campus and POST /api/campus/:id/edit accept dailyFine for library titles.
- Existing request, cancel, approve, decline, assign, close and renew endpoints enforce inventory and reservation rules.
- POST /api/desk/card issues the time-limited campus ID.

No additional services, migrations or credentials are needed. Deploy the backend before the frontend.
