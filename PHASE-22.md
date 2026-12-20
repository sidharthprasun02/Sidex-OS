# Phase 22 · Inbox and email reminders

Open **Workspace → Inbox** to search notices, filter unread items and mark individual messages or the visible page as read. Select a title to open its module. Expired notices and your own posts are excluded. Other notices follow the existing audience rules and appear for up to 30 days.

Students see unsubmitted assignments, scheduled exams, outstanding fees and active campus allocations due today or within three days. Fees and allocations remain visible for seven days after the due date. Registered participants except parents also see upcoming events. Time calculations use IST. Marking an item read silences its reminder without changing the underlying record.

## Email setup

The inbox works without email. For optional delivery, set RESEND_API_KEY and MAIL_FROM on the backend using a verified sender. Set CLIENT_ORIGIN to the frontend origin. Restart the server. Leave secrets out of Vite and source control.

Users can opt into notice emails and daily reminders independently. Existing notice subscriptions retain their settings. Parents receive notice options only. Email links to the portal and omits record details.

The backend checks up to ten eligible reminder subscriptions per minute while running after 08:00 IST. It checks each account at most hourly until a successful daily send. A database lease and per-account daily provider key protect against duplicates. A sleeping free service can delay or miss delivery. The inbox remains available when the service wakes.

## Authenticated API

- GET /api/inbox accepts page, size, q, filter, sort and order. The unread count covers the entire visible inbox.
- POST /api/inbox/read accepts an array of up to 50 visible keys and a boolean read flag. Read markers expire after 60 days.
- GET /api/notifications returns configured, enabled and digest.
- POST /api/notifications takes enabled and an optional digest boolean. Omitting digest preserves the reminder setting.

Run the server test suite with a local MongoDB memory replica set. The reminder test uses a mock provider and verifies account isolation, read state and concurrent dispatch.
