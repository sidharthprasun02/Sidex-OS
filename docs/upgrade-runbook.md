# Sidex OS upgrade runbook

Local only. Do not switch an environment until its owner signs off. All recurring charges need current written provider quotes including overages, tax and retention. No hosted plan was evaluated or purchased.

| Dependency | ₹0 choice and constraint | Trigger and configuration | Migration, acceptance and rollback | Recurring cost source |
|---|---|---|---|---|
| API and UI | Loopback Express with Vite assets, stops on shutdown | Public pilot needs approved commercial terms, always-on compute, TLS and monitoring. Configure CLIENT_ORIGIN, JWT_SECRET and VITE_API_URL | Stage approved artefacts and DNS, verify deep links, cookies, logout, CORS, readiness and tenant boundaries. Revert DNS and application together with writes frozen | Render and Vercel quotes, domain registrar, monitoring vendor |
| Database | Local replica, no redundancy | Before real records agree recovery objectives, restricted network and capacity. Configure MONGODB_URI | Encrypt snapshot, rehearse restore with original mapping, inspect indexes, reviewNumbers dry run, reconcile users, balances and audit. Restore verified snapshot separately on mismatch | MongoDB cluster, backup retention and transfer estimate |
| Private files | Existing bounded records only | Larger files require private object store, scanning and code | Migrate by manifest and checksum. Verify tenant denial, expiry, retention and restore. Keep previous reads until reconciliation | Storage, request, scanner and egress quotes |
| Delivery | No external delivery in synthetic demo | Verified domain, MAIL_FROM and RESEND_API_KEY, worker and durable queue implementation | Prove consent, retries, deduplication and restart with synthetic outbox first. Pause worker on duplicates and retain pending IDs | Provider recipient and worker usage quotes |
| Payments | Isolated simulated checkout | Merchant onboarding, reviewed SDK and webhook event ledger required before live credentials | Rehearse replay, delayed capture, independent refunds and settlement reconciliation. Disable initiation, reconcile in-flight orders and preserve ledger on rollback | Merchant terms and transaction charges |
| Optional queue cache | No Redis | Only after measured contention and budget approval | Introduce behind adapter, verify expiry and tenant keys, revert to MongoDB as source of truth | Managed cache vendor |

Before a pilot, rehearse cutover with synthetic data. Keep a migration manifest and before/after counts. Use a controlled maintenance window. Keep the assignment, correction and ERP number collections and fields through any rollback. Never let an older writer bypass a locked register or recreate a billed enrolment. Escalate discrepancies to registrar and finance leads before reopening writes.
