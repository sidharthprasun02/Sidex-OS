# Sidex OS · Phase 1

The new application lives in server/ and client/. It uses separate erp_users and erp_sessions collections. The old backend/, frontend/ and root deployment files belong to the previous prototype. No data migration runs automatically.

## Run an isolated demo

Use Node 22.16 or newer with npm. In server/, run `npm ci` then `npm run demo`. The first install may download a MongoDB binary. The demo creates a temporary local database and prints unique credentials for each of six test accounts. In another terminal in client/, run `npm ci` then `npm run dev`. Open http://127.0.0.1:5174. Use the exact hostname because the API checks the browser origin. Restarting the demo removes all demo changes and generates new credentials.

## Persistent development

1. Copy server/.env.example to server/.env. Use a dedicated development database for MONGODB_URI and a random JWT_SECRET. Generate it with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. CLIENT_ORIGIN is the exact browser origin without a trailing slash. PORT defaults to 4100.
2. In server/, run `npm run seed` once and save the generated credentials privately. Repeating it skips existing accounts. Run `npm start`. Never seed sample identities in a production database.
3. Copy client/.env.example to client/.env. VITE_API_URL must end in /api. Use `npm run dev` for the client. Run `npm run build` with the actual API origin set for a deployable build.
4. Use `npm run lint` in each folder and `npm test` in server/. Tests use an isolated MongoDB instance and do not use MONGODB_URI. Both packages support `npm run format`.

## Password recovery

The user requests a reset through Forgot password. A trusted operator independently verifies the account holder, then runs `node seed/reset.js student@campus.test` from server/ with the configured database and origin, substituting the verified email. The request must be less than an hour old. Deliver the printed private link directly to the verified person. The link expires in 15 minutes and works once. No email delivery is configured. The operator script targets persistent development or hosted databases, not the ephemeral demo. Password changes revoke all sessions.

## API

Writes require JSON and an Origin header matching CLIENT_ORIGIN. For cookie endpoints include credentials. Protected routes require Authorization with a Bearer access token.

| Method and path | Purpose |
| --- | --- |
| GET /health | Database readiness |
| POST /api/auth/login | Email and password |
| POST /api/auth/refresh | Rotate the refresh cookie |
| POST /api/auth/logout | Revoke session and clear cookie |
| GET /api/auth/me | Current identity and permission map |
| POST /api/auth/change-password | currentPassword and password |
| POST /api/auth/forgot-password | Record a recovery request by email |
| POST /api/auth/reset-password | token and password |
| GET /api/dashboard | Account summary after first password change |
| GET /api/settings | Super Admin authentication policy |

## Policy

| Role | Scope defined in server/config/permissions.js |
| --- | --- |
| Super Admin | System policy, privileged accounts and all college resources |
| Office Admin | Academic administration, enrollments, fees, notices and audit review |
| HOD | Department teaching staff, courses, schedules and reports |
| Faculty | Assigned classes, attendance, marks, assignments and notices |
| Student | Personal records and submissions |
| Accountant | Fees and student lookup |

Only authentication, the user's own account, permission display, dashboard shell and read-only authentication policy are active in this phase. The permission map reserves actions for future modules. The server must enforce resource-specific row filters and restrict role changes when those endpoints are added. A new user defaults to requiring a password change. The seeded Super Admin bypasses that flag for testing.

## Release considerations

Production expects NODE_ENV=production, HTTPS and a single trusted client origin. The client keeps access tokens in memory. Refresh cookies use HttpOnly, Secure and SameSite=None in production. Browsers blocking third-party cookies may prevent cross-site refresh. Test on target browsers and consider a same-site proxy in the deployment phase. React Router v6 is explicitly pinned to that major for this milestone. Address remaining [React Router advisories](https://github.com/advisories/GHSA-x8j4-g9rr-8j87) before public release. Verify [Vercel Hobby eligibility](https://vercel.com/docs/plans/hobby) before institutional use. The current repository root Render blueprint still targets the previous prototype.

