# Phase 29 · Session security, recovery and dashboard queries

## Sign-in security

Open My profile → Sign-in security to see when this session started, its expiry and the number of other active sessions. Refresh the count or confirm Sign out other sessions. Other sessions lose server access on their next request. The current session remains valid. Browser tabs sharing a session count as one. This control does not erase information already displayed or stored offline.

- GET /api/auth/sessions returns current timestamps and an active count without session IDs or token digests.
- POST /api/auth/sessions/revoke-others accepts an empty JSON object. It only affects the authenticated account. Both endpoints require a completed first-login password change.

## Check an encrypted backup

Use a trusted operator machine with a persistent backup directory. From server, supply BACKUP_DIR as an absolute path and BACKUP_KEY as the existing archive key through the operator environment. Use server/backup/config.example for the variable names. Keep private configuration and backups outside the repository.

Run `npm run backup:check`. This command does not connect to MongoDB. It selects the newest completed archive by its generated filename, verifies the encrypted contents and checks the creation time stored inside the archive. Partial files are ignored. A corrupt newest archive fails the check even if older copies are valid.

The default maximum age is 36 hours. Set BACKUP_MAX_HOURS to a whole number from 1 through 8760 to change it. Exit code 0 means the check passed. A missing, unreadable, damaged, stale or incorrectly keyed archive produces a nonzero exit. Check the operator clock, age limit and key if it fails. This check does not create or schedule backups.

## Recovery drill

1. Run `npm run backup:verify -- "<archive-path>"` using the archive key.
2. Set RESTORE_URI and RESTORE_DB for an isolated, empty database named with the erp_restore_ prefix. Use a separate recovery environment.
3. Run `npm run backup:restore -- "<archive-path>"`. Each batch is read back and compared against the archived BSON by document ID. Final collection counts are checked as well.
4. If verification fails, keep the source intact and retry in another empty recovery database after investigating. A failed restore can leave partial data in its target.

The automated recovery drill uses disposable MongoDB fixtures. It does not establish production backup coverage.

## Performance

A compound index supports session counts by account, credential version and expiry. Independent attendance and grade queries now run concurrently, as do fee totals and monthly collection queries. No production latency measurements were taken.
