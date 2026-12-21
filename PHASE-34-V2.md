# Sidex OS 2.0 · Platform architecture

## Pre-migration inventory at 8133045

The current deployment is single institution. One Mongoose connection holds all models. Department and course filters express roles within one college. They do not provide a tenant boundary.

| Area | Existing relationships and constraints |
| --- | --- |
| Accounts | User email is unique. Sessions, recovery, device subscriptions and role profiles reference one user. JWTs reference session and user IDs. |
| Registry | Departments own programs. Courses reference program and faculty. Enrollment links a student, program, term, section and promotion history. Applications and certificates link to campus records. |
| Academics | Slots, lectures, attendance, exam rosters, marks and assignments reference courses and people. Lessons link to attempts. Rule versions and PortalSetup use database-wide keys. |
| Operations | Invoices embed payments, aid and reversals. Notices target role, course or cohort. Parent links, facilities and allocations join people to campus services. Employee, career and support records use campus IDs. |
| Reports | Aggregations, lookups, documents, audit events, exports and attachments resolve from the same database. Some attachments are external links. |
| Jobs and state | Notification dispatch scans subscriptions. Transactions serialize through erp_registry_lock. Browser preferences and offline pages use origin storage. API responses are excluded from service worker caching. |
| Backups | The original archive selects erp_ collections except sessions and the registry lock. It misses default-named setup, rules, lessons, attempts and push devices. Password recovery fields are intentionally omitted. |

Use a database per institution to retain existing unique keys, references and joins. Keep platform registration, domains, subscription terms, support and audit data outside campus databases. Treat migration as a separate operator action. Preserve the source for rollback.

## Operating modes

MULTI_TENANT defaults to false. Normal startup never runs a migration. In single institution mode retain the current connection and authentication settings. In multi-tenant mode the application requires a separate MongoDB replica-set control database named sidex_control_<environment>. Never point this mode at the existing college database. Set the normal server variables plus the following.

| Setting | Meaning |
| --- | --- |
| MONGODB_URI | Control database connection. The service account needs access to the control database and the intended sidex_<24 hex id> databases, including index creation, transactions and dbStats. |
| PLATFORM_BASE | Operator-controlled base domain for institution subdomains, without protocol. |
| PLATFORM_ORIGIN | Exact HTTPS administration origin. Reserve it separately from college origins. |
| PLATFORM_EMAIL, PLATFORM_PASSWORD_HASH | One platform operator email and bcrypt password hash. Keep credentials outside source control. |
| PLATFORM_SECRET | Independent random signing secret of at least 48 characters. Never reuse JWT_SECRET. |
| VITE_PLATFORM_ORIGIN | Client build setting matching the platform origin. The same UI also has a /platform entry point. Only the platform origin can use its API. |
| VITE_API_URL | HTTPS API ending in /api. For same-origin proxy deployments preserve the externally verified host for requests without Origin. Enforce trusted ingress and TLS at the proxy. |

The platform operator token expires after 15 minutes and stays in memory. A campus JWT cannot be used at platform endpoints. The platform has no impersonation or student, employee, grade, invoice or document lookup endpoint. Identifiable campus access is denied entirely. Support summaries are submitted explicitly by campus Super Admins. Keep personal data out of them. The portal lists the latest 100 billing, support and audit entries per category. Financial entries use integer minor units and unique per-institution references. No payment provider is involved.

## Provisioning and isolation

1. Register a new institution in the platform dashboard. The subscription form supplies editable plan presets. Review limits before saving. For an existing database use the migration workflow instead of registering it first.
2. For a new, empty institution only, run npm run bootstrap -- owner@example.test INSTITUTION_ID from server in a private terminal with the multi-tenant environment. Give the temporary password to the verified administrator privately. The platform UI never sees the password. The first campus session requires a password change.
3. Provision DNS and TLS separately after approval. Subdomains must sit under the configured operator domain. A customer alias is accepted only after the exact TXT value is verified under _sidex.<hostname>. Challenges expire after 24 hours. Remove the alias before giving up the domain. Verification does not purchase, configure or renew domains.
4. The selected origin maps to a registered institution. The backend checks token tenant, active account, credential version and session in that database before granting protected access. Refresh cookies are institution-specific. The tenant database name is the immutable institution identifier boundary. Mongoose models, indexes, joins, registration locks, transactions, reports and attachments use that connection. Connection handles are cached per root connection and institution. Static offline caches are origin-specific and exclude API responses. External attachment links remain subject to their host's access policy.
5. The four optional modules are careers, campus services, student support and course lessons. Core academic and account functions remain bundled. Licence checks count existing accounts including disabled ones. Storage uses MongoDB dataSize before writes, so an individual write can take usage above the cap. Deletion remains available at capacity. Subscription dates use UTC. Trial periods fall inside the contract. Grace preserves normal access. After grace, business writes stop, while authentication and platform support remain available. Suspension blocks campus access. No expiry action removes data.
6. Renewals appear within 30 days in the operator dashboard and campus Super Admin workspace. Email jobs run per institution, skipping suspended and read-only tenants. Recovery and notification links use the primary campus origin. Test delivery only with isolated recipients after separate approval.

## Migration rehearsal and recovery

Use a private terminal in server and an isolated environment. Keep the original database and archive. Set BACKUP_URI and BACKUP_DB to the source, BACKUP_KEY to the existing archive key, BACKUP_DIR to a private absolute folder and BACKUP_FILE to the resulting archive. Use a fresh npm run backup with this release. Freeze source writes during the final snapshot and comparison. This migration assumes the entire source belongs to one institution. It cannot partition a mixed database.

Example input file outside Git, using a unique 24-character lowercase hexadecimal ID for each campus.

    {
      "id": "1234567890abcdef12345678",
      "name": "Example College",
      "slug": "example-college",
      "contract": {
        "plan": "Starter", "status": "active", "studentLimit": 500,
        "facultyLimit": 50, "storageMB": 250, "disabled": [],
        "start": "2026-01-01", "expiry": "2027-12-31", "trial": null, "grace": 7
      }
    }

- Run npm run tenant:migrate -- dry-run institution.json. This checks the archive key, freshness, source coverage, record counts, BSON content, active administrator, selected references and empty destination. Unrecognized collections stop migration for review. Live sessions, reset secrets, scan tickets and registry locks are excluded.
- After approval, set CONFIRM_INSTITUTION to the exact ID and use npm run tenant:migrate -- apply institution.json. The restore verifies inserted batches and counts, then verifies the source again and registers the destination as suspended. A repeat run recognizes a registered migration. An interrupted nonempty staging database is never overwritten. Inspect it and use a new destination ID for a fresh attempt.
- Review counts and provision the intended host before enabling the institution. Require fresh login. Back up each tenant separately, with separate archive directories and keys, and include the control database in the operator backup plan. The ERP archive tool does not capture platform metadata.
- To roll back, use npm run tenant:migrate -- rollback institution.json with the same confirmation. This suspends the imported institution without deleting either copy. Reconcile any writes after cutover before restoring traffic to the original server and database. No automatic traffic switch is performed.

## Local verification

Nine backend suites passed with 77 tests, including two disposable institutions with matching account emails and department codes. Tests cover concurrent queries, joins, tenant JWT and refresh isolation, scoped writes and audit, licence enforcement, module and renewal states, billing, support, simulated DNS TXT challenges, invalid backups, repeat migration and rollback. The client passed 32 unit tests, lint and a production build with a large-chunk warning. Chrome ran seven dashboard flows and the separate platform operator workflow with local API fixtures. The platform layout was checked at 320, 768 and 1440 pixels. No real provider DNS, external notifications, scale benchmark, production cutover or production data access was tested.
