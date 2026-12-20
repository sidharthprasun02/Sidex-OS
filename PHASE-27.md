# Phase 27 · Hostel and transport

Open **Campus services** and select **Hostel** or **Transport**.

## Students

Choose an available room or route. Where a route has a pickup schedule, select a stop before requesting a pass. Times are in IST. Your selection appears under Passes & requests.

With an active, unexpired allocation, select another available room or route to request a transfer. The original bed or seat remains yours until approval. You can cancel a pending transfer. A request does not reserve the destination. If it fills up, the office can wait for space or decline the request.

## Office

Admins and super admins can add optional pickup times when creating or editing a route. Enter up to 50 lines in increasing order on the same day. Use this format.

    07:30 Central Station
    07:55 North Gate

Existing routes without scheduled stops still work. Editing an occupied route or one with pending requests remains blocked.

Choose a free bed or seat when assigning or approving, or use First available. The server checks availability again at approval. Use the Transfers filter to review pending changes. Confirm the new expiry date when approving. Approval closes the old allocation and activates the new one in a single database transaction. The old pass becomes inactive. Decline or cancel pending transfers before closing the original allocation.

Occupancy CSV includes all matching rooms or routes across pages. Pending totals include transfer requests. Neither pending requests nor transfers consume capacity until approved. Archived rows show zero available places. The report omits student identities.

## API

- GET /api/campus supports filter=Transfers in the activity view and report=all in the office catalogue view for Hostel and Transport.
- POST /api/campus and POST /api/campus/:id/edit accept an optional stops array for Transport.
- POST /api/campus/:id/transfer uses the destination facility ID, its version, the previous allocation ID in previous, and pickup where applicable.
- Request and assign accept pickup. Assign and approve accept an optional integer unit.
- Existing cancel, approve and decline actions handle pending transfers.

No new credentials or migration are required. Deploy the server before the client. Pickup times are schedules entered by staff. Live vehicle tracking is outside this release.
