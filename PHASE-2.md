# Sidex OS · Phase 2

This release includes the Phase 1 authentication system and the academic directory. The new application uses client/ and server/. The previous frontend/ and backend/ are separate prototypes. Do not deploy their root Render blueprint for this application.

## Quick start

Use Node 22.16+ and npm. Run these commands in two separate terminals from the extracted project.

**API and disposable database**

```sh
cd server
npm ci
npm run demo
```

**Client**

```sh
cd client
npm ci
npm run dev
```

Open http://127.0.0.1:5174. Use the six randomly generated emails and passwords printed by the server. The first install downloads a MongoDB development binary. The demo uses a single-member MongoDB replica set. All changes disappear when the process stops. The default API uses port 4100. If running multiple demos, set DEMO_PORT on the server and match VITE_API_URL in client/.env.development.local, including /api. Restart Vite after changing environment files. This workspace's running Phase 2 preview uses 4102.

For persistent data, follow the environment and recovery instructions in PHASE-1.md. Set MONGODB_URI to a dedicated Atlas development database or a local replica set. Registry writes use MongoDB transactions and require replica set support. A standalone mongod does not support this workflow. Run npm run seed in server/ for sample data, then npm start. Never run the development seed against institutional records. There is no automatic migration from the older prototype.

## Workflow

1. Use Super Admin to open Departments. Create a department, then open Programs and select the department and total semesters.
2. In People, create a Head of Department or Office Admin. Each new account receives a single randomly generated temporary password. Deliver it privately and require a password change on first login. The existing role is immutable. Account edits update profile and identity together.
3. Create faculty and student accounts in the appropriate department. Student profiles include a guardian and phone number. Faculty and administrative profiles include a designation and phone number. My profile only returns the signed-in user's own details.
4. In Courses, select a program and an active faculty member. Specify credits, batch start year, semester and section. A course code is unique within this combination.
5. In Enrollment, choose the program and an active student from that department. Enter a unique roll number and the corresponding batch, semester and section. A student has one current enrollment. Editing it updates the student's course list immediately on the next fetch. All matching courses are required courses. Electives and historical enrollment are outside this phase.
6. View records with search, filtering, sorting and page sizes of 10, 25 or 50. Reassign linked records before deleting a parent. Removing a user disables the account and revokes its sessions. Restore permits a new sign-in. Deleting an unlinked academic record is permanent.

## Directory permissions

| Role | People | Departments and programs | Courses | Enrollment |
|---|---|---|---|---|
| Super Admin | All non-root roles | Manage | Manage | Manage |
| Office Admin | Students and faculty | Manage | Manage | Manage |
| HOD | Own faculty | Own department, read | Own department, manage | Own department, read |
| Faculty | Own profile | — | Assigned, read | — |
| Student | Own profile | — | Current cohort, read | Own, read |
| Accountant | Own profile | — | — | — |

All six roles can see their own profile. The role permission view also describes capabilities reserved for future phases. Other accounts cannot create or edit Super Admin identities. Exact eligibility rules and allowed actions are in server/config/permissions.js.

## Additional API

All operations require an authenticated session after the first password change. Send JSON and the configured Origin for writes. Use an empty JSON object for DELETE and restore requests. PATCH replaces the complete editable form. IDs are MongoDB ObjectId strings.

| Route | Methods |
|---|---|
| /api/profile | GET |
| /api/users | GET, POST |
| /api/users/:id | PATCH, DELETE (disable) |
| /api/users/:id/restore | POST |
| /api/departments, /api/programs, /api/courses, /api/enrollments | GET, POST |
| /api/departments/:id, /api/programs/:id, /api/courses/:id, /api/enrollments/:id | PATCH, DELETE |

List endpoints accept q, page, size, sort and order. They return data.items, data.page, data.size and data.total. Filters include role and active for accounts, code for departments, semesters for programs and batch, semester, section and program for courses and enrollments. See server/config/academicValidation.js for allowed sort fields and request schemas. Account creation returns a temporaryPassword only in the successful creation response.

## Verification

Run npm run lint in both folders, npm test in server/ and npm run build in client/ with VITE_API_URL set. Tests use isolated databases. The React Router v6 advisory from Phase 1 still needs resolution before public launch. Live Atlas, Render and Vercel deployment and real student data have not been tested here.

The next milestone covers attendance, grade entry, results and scheduling.

