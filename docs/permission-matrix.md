# Sidex OS base permissions

Each cell lists allowed actions. A dash denies every action. Unlisted actions and unknown roles are denied. These are base role permissions. Department, course, ownership, verified family links, active duty, subscription and module checks can further restrict access. Platform operator access uses a separate authentication system. See the authority and workflow boundaries in implementation-status.md.

Review every change to this table before granting access. Regenerate from the server directory with node permission-matrix.mjs after a policy change. The regression suite checks the committed table independently of regeneration.

| Resource | super_admin | admin | hod | faculty | student | accountant | parent |
|---|---|---|---|---|---|---|---|
| administration | create, read, update | create, read, update | - | - | - | - | - |
| admins | create, delete, read, update | - | - | - | - | - | - |
| assignments | create, delete, read, update | read | read | create, delete, read, update | read, submit | - | - |
| attendance | create, delete, read, update | read | override, read, review | create, read, request, update | read | - | - |
| audit | read | read | - | - | - | - | - |
| campus | allocate, manage, read | allocate, manage, read | - | - | read, request | - | - |
| careers | manage, read, review | manage, read, review | - | - | apply, read, respond | - | - |
| courses | create, delete, read, update | create, delete, read, update | create, delete, read, update | read | read | - | - |
| dashboard | read | read | read | read | read | read | read |
| departments | create, delete, read, update | create, delete, read, update | read | - | - | - | - |
| desk | capacity, cover, identity, issue, read, report, review, verify | capacity, cover, identity, read, report, review, verify | capacity, cover, read, report, review, verify | complete, issue, read, report, verify | apply, card, checkin, read | - | - |
| documents | - | - | - | - | read | - | - |
| enrollments | create, delete, read, update | create, delete, read, update | read, transfer | - | read | - | - |
| exams | approve, hold, publish, read, report, resolve, schedule, score, submit | hold, publish, read, report, schedule | approve, read, report, resolve, schedule | read, report, score, submit | read, request | - | - |
| faculty | create, delete, read, update | create, delete, read, update | create, delete, read, update | - | - | - | - |
| family | link, read, revoke | link, read, revoke | - | - | - | - | read |
| fees | approveLetter, authorizeReversal, create, delete, read, report, reverse, review, update | approveLetter, authorizeReversal, create, delete, read, report, reverse, review, update | - | - | read, request | create, delete, read, report, reverse, review, update | - |
| heads | create, delete, read, update | - | - | - | - | - | - |
| insights | - | - | - | - | read | - | - |
| institution | alumni, assets, clubs, events, leave, moderate, organize, payroll, payslips, read, release, report, review | alumni, assets, clubs, events, leave, moderate, organize, payslips, read, report, review | alumni, clubs, events, leave, payslips, read, review | alumni, clubs, events, leave, payslips, read, verifyAchievement | alumni, clubs, events, joinClub, profile, read | alumni, clubs, events, leave, payroll, payslips, read | - |
| marks | create, delete, read, update | read | read | create, read, update | read | - | - |
| notices | create, delete, read, update | create, delete, read, update | create, delete, read, update | create, delete, read, update | read | read | read |
| performance | read | read | read | read | - | - | - |
| profile | read, update | read, update | read, update | read, update | read, update | read, update | read, update |
| programs | create, delete, read, update | create, delete, read, update | read | - | - | - | - |
| questions | read, review | - | read, review | create, read | read | - | - |
| registry | documents, fund, issue, read, review | documents, fund, issue, read, review | - | - | documents, read | fund, read | - |
| reports | - | - | read | - | - | - | - |
| services | finance, read | finance, read | - | read | read, request | finance, read | - |
| settings | read, update | - | - | - | - | - | - |
| students | create, delete, read, update | create, delete, read, update | read | - | - | read | - |
| support | plan, read, report, resolve, summary | read, report, resolve, summary | plan, read, report, summary | read, report | read, submit | - | - |
| timetable | create, delete, read, update | read | create, delete, read, update | read | read | - | - |
| users | create, delete, read, update | create, delete, read, update | create, delete, read, update | - | - | - | - |
