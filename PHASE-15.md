# Phase 15 operations guide

## Release checks

Run npm ci and npm run lint in each of client and server with Node 22.16 or newer. In server run npm test. In client run node --test tests/*.test.js and npm run build with VITE_API_URL configured. The GitHub workflow repeats these checks on pushes and pull requests. Tests use disposable MongoDB instances and may download a MongoDB binary.

The API checks field names, nesting and duplicate query keys. It limits exports to 12 per account per minute per process. Restarting the process clears these counters. Dashboard counts can run concurrently, performance queries select fewer fields and new indexes cover common filters. Benchmark with representative data before estimating speed gains.

## Prepare a backup host

Use a trusted machine with persistent storage. Run commands from server after npm ci. Keep credentials off Render and out of Git. Copy [the configuration template](server/backup/config.example) to a private file outside this checkout. Restrict file access to the operator. Set DOTENV_CONFIG_PATH to its absolute path in the current shell. Check for existing environment variables that could override the file.

- BACKUP_URI uses a read-only Atlas account with collection and index listing access. Allow the host IP in Atlas.
- BACKUP_DB names the source database. BACKUP_DIR must be an absolute path outside this repository.
- BACKUP_KEY is 64 hexadecimal characters. Generate it once in a private terminal with the command below. Save a separate copy in a password manager. Losing it prevents recovery. Keep each old key until its archives expire.
- Leave RESTORE_URI and RESTORE_DB blank on the backup host.

```sh
node --input-type=module -e "import {randomBytes} from 'node:crypto';console.log(randomBytes(32).toString('hex'))"
```

## Create and verify

```sh
npm run backup
npm run backup:verify -- "/absolute/path/to/archive.campusbak"
npm run backup:schedule
```

Use the actual path printed by the first command. Verification requires only the key and file. Scheduling starts immediately, waits 24 hours after success and retries failures after one hour. The process must stay running. Use one supervised instance. Monitor failures, file age and free space. No automatic pruning or offsite copy is configured. Store a second encrypted copy separately and apply your institution's retention policy.

The tool captures ERP documents with [MongoDB snapshot reads](https://www.mongodb.com/docs/manual/reference/read-concern-snapshot/). Avoid schema changes during backup because collection and index metadata are read separately. Only collection names matching `^erp_[a-z_]+$` are included. Sessions, registry locks and password reset fields are excluded. Archives contain private records and password hashes. They use compressed BSON and [Node AES-256-GCM](https://nodejs.org/api/crypto.html). Verification loads encrypted data into memory with a 640 MiB file limit. Allow extra memory for decryption and decoding.

## Rehearse recovery

1. On an isolated host use a separate private config with BACKUP_KEY and RESTORE_URI scoped to a fresh empty database. Give the recovery account permission to create collections, insert documents and build indexes only there. Set RESTORE_DB to a unique name such as erp_restore_drill01. Leave source settings blank.
2. Verify the file as above. Run `npm run backup:restore -- "/absolute/path/to/archive.campusbak"`. Restore validates the archive before writing, rebuilds indexes and checks counts.
3. Writes span multiple batches. If interrupted, quarantine the partial database and retry with a new empty target.
4. Compare counts, indexes and representative student, course and fee references. Test role access in isolation with fresh signing secrets and outgoing communications disabled. Record the recovery time and archive date. Production cutover requires a separate decision.
