# Phase 23 · Placement and internship workflows

## Students

In Careers → Opportunities, choose Save résumé to store an HTTPS link. The saved default belongs to your account. Change or clear it in Manage résumé. Check the prefilled link before applying. You can change or omit it on each application. The office sees the link submitted with the application. Changing your default later leaves submitted links unchanged.

In Careers → Applications, open the history to see interview dates and times in IST, instructions and offer letters. Use View & respond to accept or decline an offer. The inbox links to Applications for upcoming interviews within three days and unanswered offers. A rescheduled start time generates a new reminder. Responding removes the offer reminder.

## Placement office

Register a company and publish a placement or internship with a deadline and minimum semester. Review applicants under Applications. Shortlist candidates before scheduling interviews. Choose a future date and start time in IST, then include the meeting location or joining instructions in the shared note. Rescheduling preserves the original event. The system checks for simultaneous starts across a student's active interviews. It does not track duration, room capacity or interviewer availability.

When offering a position, optionally attach an HTTPS offer letter link. Restrict access at the document host to the recipient and authorized staff. The ERP stores URLs only. External file contents and access permissions can change independently.

The application outcomes report follows the search, type and status filters across all pages. Each application contributes at most once to each stage reached, even after rescheduling. Counts represent applications, so one student may contribute multiple applications. Download CSV exports aggregate counts only.

## API changes

- POST /api/careers/resume saves a student's url or removes it with null.
- GET /api/careers?view=openings includes the student's saved resume link for their own account.
- POST /api/careers/:id/apply accepts an optional resume link alongside portfolio.
- POST /api/careers/:id/review requires date and start for Interview and accepts letter for Offered.
- GET /api/careers?view=applications includes summary for placement staff.
- GET /api/inbox supports Interview and Offer filters.

No new environment variables or file storage services are needed. Existing date-only interview records remain readable. Deploy the server and client together because new interview submissions require a start time.
