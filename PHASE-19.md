# Phase 19 · College records

This release includes the local Phase 18 changes. Use the existing server and client configuration. No new paid service or package is required. The server initializes admissions, certificate and scholarship collections. Sign in again after the upgrade to refresh the sidebar permissions.

## Admissions

Applicants use /admissions without a college account. The form lists existing programs. Save the tracking code immediately and keep it private. Its digest is stored in MongoDB. Track with the same email and code. The portal has no email delivery, inbox ownership check or lost-code recovery.

Admins and super admins open College records → Admissions. Start a review, then offer or decline. Only the latest reply is displayed to the applicant. Check applicant identity independently before enrollment. An offer creates no account or student record. Use existing registration and enrollment workflows after acceptance.

## Scholarships

Office administrators and accountants can publish a scheme, enter eligibility instructions and a maximum in rupees per invoice, set a deadline and close applications. Students open Fees → Transfers & scholarships and select a published scheme or enter an external scheme. The server checks the available balance and cumulative approved credit for a published scheme on the same invoice. Eligibility, external requests and duplicate awards across invoices require manual review. Closing a scheme stops new applications. Pending applications remain available to reviewers.

## Verification

Admins and super admins issue certificates to active students by email. Students can view and print their own certificates in College records. The QR code contains a verification link. Anyone holding it can see the student name, title, issue date and current validity. Keep sensitive details out of titles. Verification covers only the displayed fields. A revoked certificate remains in history.

In Campus services, open the activity list for Library, Hostel or Transport. View pass is available for current issued copies, beds and seats. The existing request, assignment, renewal, return and closure workflows remain in place. The verification response shows initials and service code, with dates and status. The assigned unit and full student record are not publicly disclosed. Check identity separately. Expiry, closure or student deactivation invalidates a pass.

Open /verify or scan the QR with a phone. Verification needs an internet connection. The URL fragment carries a server-signed reference. Rotating JWT_SECRET invalidates previously printed links. Generate replacement copies from the portal afterward. Protect backups because they include applicant details and student records.

## API

| Access | Methods and paths |
| --- | --- |
| Public | GET /api/public/programs, POST /api/public/apply, /api/public/track and /api/public/verify |
| Role-scoped | GET /api/registry with view set to admissions, certificates or schemes |
| Office | PATCH /api/registry/admissions/:id/review |
| Office | POST /api/registry/certificates and PATCH /api/registry/certificates/:id/close |
| Office and accounts | POST /api/registry/schemes and PATCH /api/registry/schemes/:id/close |
| Student or office | POST /api/registry/pass |
| Student | POST /api/fees/:id/request with an optional published scheme ID |

Registry lists support q, page, size, filter, sort and order. Public submissions and lookups are rate-limited. Run a test with a disposable applicant, review it as an administrator, check student isolation and scan printed samples before collecting real applications.
