# Sidex OS 2.0 implementation inventory

Baseline 009c591. The 2.0 brief restarts numbering at 31. Preserve the earlier dashboard, QR check-in, learning and performance releases.

| Layer | Existing implementation | Next work |
| --- | --- | --- |
| Client | React Router in client/src/main.jsx, Provider, ProtectedRoute, Shell and navigation.js. Shared UI, CoursePicker, Tools, Records, dialogs and Recharts. | Consolidate token overrides and persistent navigation. Preserve existing routes and mobile drawer. |
| API | Express app.js mounts routes/auth.js, feature routers and services. Central permissions and scoped course queries. JWT access, refresh sessions, password-change enforcement and audit context. | Extend overview in place. Add filters only where the underlying queries support consistent scope. |
| Data | Mongoose models for academics, users, sessions, teaching, operations, learning, registry, institution, campus, careers, support and lectures. One enrollment per student. | Account status and enrollment are independent. Tenant ownership and migration validation are future work. |
| Workflows | Fees, assignments, LMS, timetable, exams, placements, family and administration have working role-specific flows. File sharing uses links. Finance records manual transfers. | No live gateway, tenant switch, backup telemetry or AI provider assumed. |
| Verification | Client Node tests, eight Jest suites including seven-role journeys, disposable replica sets and a separate production browser runner. | Keep development checks isolated. Never run the production runner for this branch. |
| Legacy | Original frontend and backend prototypes duplicate client and server. Phase documents 1–4 and 8–30 describe earlier releases. | Leave archived applications untouched. Use versioned phase notes. |
