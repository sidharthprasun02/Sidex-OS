# Release gates

Local synthetic evaluation only. Staging, institutional pilot and production are blocked.

- [x] Disposable two-institution login, password change, faculty edit, student view, document submission and simulated checkout.
- [x] Temporary replica integration tests for invoice retry, scoped approval, clock boundaries and document lifecycle.
- [x] Isolated checks for historical timetable reconstruction, promotion archives, matching elective seat transfers, incomplete attendance reminders, walk-in conversion and tied programme rankings.
- [x] Simulated mail outage, expired subscription lease, concurrent claims, bounded retries, privacy and audited manual requeue. A disposable worker crash and replacement process verified delivery key reuse against the mock transport. A supervised worker, provider deduplication and real delivery remain staging checks.
- [x] Both synthetic colleges completed a faculty save after one simulated queue refusal. Confirmed timeouts and conflicts are not automatically retried in client tests.
- [x] Local tests compare the committed base permission matrix against server decisions. Readiness checks, redacted log fields, storage measurement failures and managed capacity refusals are covered locally.
- [ ] Verify actual database command permissions, index overhead and headroom on the intended host before enabling tenant registration. Confirm monitoring ownership and backup timestamp updates.
- [x] Added the disposable mixed workload, concurrency checks for private student summaries and pagination, and keyboard navigation tests. See implementation-status.md for the measurements.
- [x] Added synchronized two-institution traffic with cross-origin token rejection, overlapping identities and per-campus read and register checks. From server run node benchmark.mjs 15000 --mixed --two-colleges --strict for 250 clients per institution.
- [x] Added an isolated local API process, separate RSS and event-loop measurements, selectable service pool size, a three-minute traffic mode and a strict 512 MiB API memory check. See README for commands.
- [x] Added a six-minute local workload with per-minute traffic, latency and API RSS reporting and streamed register verification. Review both the overall latency and the worst minute in implementation-status.md before interpreting results.
- [x] Completed two hours of paced traffic across two local institutions with 202 rotating synthetic sessions, 120 measured minute windows and persisted register verification. See implementation-status.md.
- [x] Verified equal (250/250) and uneven (350/150) six-minute runs on disposable data. Aggregate latency passed. North missed an attendance minute under skew.
- [x] Compared 12 minutes of uneven 350/150 traffic with pools of 10 and 16. The 16-connection run met aggregate goals but exceeded 1500 ms North attendance p95 in minute 12. Check the tail before approving any production profile.
- [x] Verified two hours of paced 140/60 traffic at 16 connections with nine renewals per account, per-minute latency and database checks.
- [ ] Verify a sustained mixed workload with realistic tenant distribution. Capture rejected attempts separately from final failures. In server, node benchmark.mjs 15000 --mixed --strict runs one minute with 250 preconnected clients. Use 30000 to repeat with 500. Without --mixed, node benchmark.mjs 10000 --strict runs the first three local stages. Use 30000 instead of 10000 only on suitable hardware to include 250 and 500 concurrent requests. Add --shared-http for an independent preconnected loopback test. Compare only runs using the same mode. Exit 2 signals missed latency targets. Exit 1 indicates an execution or correctness failure. Keep deployments blocked if agreed targets fail.
- [ ] Reproduce clean lockfile install and persistent restart on supported hardware. Confirm service worker cache isolation, mobile layouts and keyboard paths.
- [ ] Sign off academic authority, acting mandates, grade release, capacity rules, partial payments, protected records, privacy and retention.
- [ ] Validate dated timetable and substitute binding, transfers, late correction notifications, eligibility flags and archived terms.
- [ ] Check full menu matrix, tenant and role denials, expired sessions, recovery, sensitive MFA and delegated access.
- [ ] Run institution-approved synthetic load stages and collect latency, retries, pool and memory metrics. Review error budget and cost ceilings.
- [x] Local encrypted restore exercised separate platform and college sources, wrong destinations, stale files, index checks, missing references and inconsistent invoice totals.
- [ ] Demonstrate stale backup alarms, wrong-key denial and encrypted isolated restore for control, tenant and files. Verify recovery objectives, permissions, references, accounts, indexes and finance totals.
- [ ] Verify alert ownership, job restart, provider failures, secret rotation and rollback in staging. Keep unverified adapters disabled.
- [ ] Record registrar, finance, security and institutional approvals, named incident contacts, staff training, reconciled imports and post-launch monitoring before any real records.
