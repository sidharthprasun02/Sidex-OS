# Phase 12 · Family portal and announcements

## Parent access

An office admin or super admin creates a Parent account under Users without a department. After verifying the relationship and authorization to share records, open Family portal and link the parent and student by their existing account emails. A parent can have multiple links. The guardian text field grants no access. Editing either account email clears the link. Inactive students are hidden.

Parents change their temporary password at first sign-in. The portal lists linked students and provides a read-only summary of enrollment, attendance by course, released grades and aggregate fees. It excludes payment references, unreleased marks and private contact details. Revoke a link from Family portal to block further reads. Revocation cannot remove information a parent has already seen.

The disposable demo includes one parent linked to one student. Persistent installations require explicit linking by the office. Do not seed sample accounts into a live database.

## Announcements

Publish from Notices. Important announcements appear first. An optional final display date is inclusive in India. Existing role, course, batch and department restrictions apply. Use Parent as the audience for family announcements without a department or batch. A parent does not inherit a student's notice feed.

## Optional email

Email is off by default. To enable it on a persistent server, configure RESEND_API_KEY and MAIL_FROM with a verified sender, then restart. Keep credentials on the backend. See [Resend email API](https://resend.com/docs/api-reference/emails/send-email) and [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys). Check provider limits before enabling a large deployment.

Users opt in or out under Notices. The worker checks up to 15 subscriptions each minute while the server is awake. It groups new visible notices into one generic email with a portal link. It omits notice text, grades, payment details and student names. It excludes the user's own posts. Delivery may be delayed during server sleep or provider throttling. This is a small-campus notification worker without guaranteed delivery. The local demo never starts the sender.

## Endpoints

| Method | Path | Access |
|---|---|---|
| GET | /api/family | Office link directory or parent's own links |
| POST | /api/family | Office links parent and student accounts |
| DELETE | /api/family/:id | Office revokes a link |
| GET | /api/family/:id | Linked parent only |
| GET or POST | /api/notifications | Own delivery preference |
| GET or POST | /api/notices | Existing permissions, Important filter and optional expires field |

## Verification and rollout

Run npm test in server, then node --test tests/*.test.js and npm run build in client. Tests use disposable database records and a mock mail sender. Before enabling email for real accounts, test delivery to a consenting recipient and confirm sender configuration. Deploy the API and client together and renew existing sessions. No data migration is needed.
