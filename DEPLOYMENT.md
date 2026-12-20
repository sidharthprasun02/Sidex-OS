# Sidex OS · Phases 1–3

Deploy **client** and **server** from main. Keep secrets out of Git and browser environment variables.

1. [Atlas](https://cloud.mongodb.com/) — create a free M0 cluster and a database user with readWrite on campus_os. Allow your current IP for initial setup. Copy the Drivers connection URI, URL-encode the password and insert /campus_os before the query string. Save it as MONGODB_URI in the ignored server/.env file.
2. From server on your computer use Node 22.16+, run `npm ci` and then `npm run bootstrap -- your@email.example` with your real email in a private terminal. Save the printed temporary password. This requires an empty ERP user collection. Skip for an existing installation. Never run the demo seed against production.
3. [Vercel](https://vercel.com/new) — import sidharthprasun02/Sidex-OS, select client as Root Directory, Vite, npm run build, dist. Set VITE_API_URL to the expected https://campus-os-api.onrender.com/api for the initial build. Record the stable production origin. Wait for step 5 before signing in.
4. [Render](https://dashboard.render.com/blueprint/new?repo=https://github.com/sidharthprasun02/Sidex-OS) — select the repo and main branch, review render.yaml and choose the free service. Set MONGODB_URI and CLIENT_ORIGIN (exact Vercel HTTPS origin without trailing slash). Render generates JWT_SECRET. In the service Connect menu copy outbound IP ranges into Atlas Network Access and retry deployment if necessary. Remove temporary local access when done. Avoid opening Atlas to 0.0.0.0/0, which allows connection attempts from any IP.
5. Confirm the actual Render URL plus /health returns ready. Update VITE_API_URL in Vercel Production to the actual Render URL plus /api and redeploy. Sign in, change the temporary password, refresh and test logout. Cross-site cookie restrictions may prevent session refresh. Free services may sleep. Check hosting terms before using real student data.

See PHASE-1.md through PHASE-3.md for local testing. The instructions below cover the archived prototype only. The root Render blueprint now targets the current app.

# Legacy prototype

Use Node.js 22.16+ and npm. Install with npm ci in each of backend and frontend. Run npm test in backend and npm run build in frontend after setting the API URL.

## Local preview

1. Run npm run demo inside backend. The process listens on 127.0.0.1 port 8081 and prints a new temporary password for student_demo, faculty_demo and admin_demo. All demo data disappears on restart.
2. In frontend/.env.development.local set VITE_API_URL=http://127.0.0.1:8081 and VITE_DEMO=true on separate lines. This file is ignored by Git.
3. Run npm run dev inside frontend. Open http://127.0.0.1:5173/login and choose the matching role. Replace any autofilled values.
4. For persistent local development, switch the URL to http://127.0.0.1:8080 and remove VITE_DEMO. Restart Vite. Configure backend/.env using .env.example with a private random JWT key of at least 32 characters, a MongoDB URI and allowed browser origins. Run npm start in backend. Never commit .env files.

## Publish from the repository

1. Commit the source, lockfiles, render.yaml and frontend/vercel.json to a repository accessible to both hosts. Keep credentials out of Git.
2. Create a [MongoDB Atlas cluster](https://www.mongodb.com/docs/atlas/connect-to-cluster/) and a dedicated database user with readWrite only on campus_os. Copy the driver URI, include /campus_os before the query string and percent-encode reserved characters in credentials.
3. Create a [Render Blueprint](https://render.com/docs/blueprint-spec) from render.yaml at the repository root. Set MONGO_URL to the private URI. Set CLIENT_ORIGIN to the intended Vercel origin including https and no trailing slash. Update it after Vercel assigns a domain if needed. Render generates the signing key. The service runs npm start and uses Render's PORT.
4. In the Render service's Connect menu find the [outbound addresses](https://render.com/docs/outbound-ip-addresses). Add the service's outbound ranges to Atlas Network Access. Redeploy if the first connection timed out. Confirm GET /health on the assigned API URL returns HTTP 200 and ready true.
5. Import the repo on [Vercel](https://vercel.com/docs/frameworks/frontend/vite) with Root Directory frontend and framework Vite. Set VITE_API_URL to the actual HTTPS Render service origin without a trailing slash, then deploy. Never put secrets in VITE variables. Leave VITE_DEMO unset. Redeploy after API URL changes. Check CLIENT_ORIGIN on Render matches the final site origin exactly. Use a comma-separated allowlist for additional trusted origins.
6. Register a student via /signup. To establish the first administrator, verify the account identity and exact document ID in Atlas Data Explorer, then edit only that user's role field to admin. Sign out and sign in using Admin. In People, verify each faculty account before changing its role. Existing users without a role default to student. There are no default production passwords.
7. Check refresh on /dashboard, publish a test notice as faculty, and verify a student can see it but cannot publish or access People. Verify newly created records survive a backend restart.

## Academic workflow

1. In People, assign the faculty role to verified teachers. The sign-in tab says Teacher and uses the faculty role internally.
2. In Subject management, create a subject for each section. Assign one teacher and select enrolled students. Manage lets an admin change membership or archive and restore a subject. Reassign classes before demoting a teacher.
3. Under Teaching, record attendance by date and session name. Use different names for multiple lectures on the same date. Excused sessions do not affect attendance. Use View or edit to correct a record.
4. In Marks, leave ungraded scores blank. A zero counts toward the total. Overall marks divide earned points by possible points for graded assessments and assignments.
5. Teachers publish assignments. Students submit text with an optional HTTPS file link. Files stay with the original provider. Deadlines use India time. Teachers can grant another attempt after the deadline by requesting revision. A new submission replaces the previous answer. Graded work stays locked until returned for revision.
6. Activity shows the latest 100 changes per subject. CSV exports include academic records. Store exports privately. If two people edit the same record, copy your draft before refreshing.

## Scope

MongoDB stores accounts, roles, notices and academic records. Each subject uses one versioned document, so test class sizes and storage before a large rollout. Timetable, syllabus, library, exam, fees, housing, travel and campus life pages display sample content. Do not use those pages to collect payments or manage official records. Public registration is open to anyone as a student. Restrict registration to verified campus members before posting private information. Sessions last eight hours. Sign out clears the browser tab's session. Role changes apply on the next API request. Refresh to update navigation. Rate limiting is per API process.

## Sidex OS production URLs

Use https://sidex-os-erp.vercel.app for CLIENT_ORIGIN and retain https://campus-os-erp-gamma.vercel.app as LEGACY_CLIENT_ORIGIN while the old portal is active. Vercel rewrites /api/* and /health on the primary host to the existing Render service. Keep VITE_API_URL pointed at the original Render /api endpoint for legacy sessions. Each website uses its own cookie scope. Accounts and records remain in the same database.

Run the live browser suite with TEST_LEGACY=1 to exercise the old site. The default checks the primary site. Remove the legacy allowlist entry before releasing the old domain.
