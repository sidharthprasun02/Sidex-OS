import "dotenv/config";
import mongoose from "mongoose";
import { setTimeout as sleep } from "node:timers/promises";
import {
  createBackup,
  restoreControl,
  restoreBackup,
  inspectBackup,
  backupKey,
  checkLatest,
} from "./archive.js";

const [action, file] = process.argv.slice(2);
const env = process.env;
async function run() {
  backupKey(env.BACKUP_KEY);
  const kind = env.BACKUP_KIND ?? "tenant";
  if (!["control", "tenant"].includes(kind)) throw new Error("Invalid backup kind");
  if (action === "verify") return inspectBackup(file, env.BACKUP_KEY, kind);
  if (action === "check")
    return checkLatest(
      env.BACKUP_DIR,
      env.BACKUP_KEY,
      Number(env.BACKUP_MAX_HOURS || 36),
      Date.now(),
      kind,
    );
  const restore = action === "restore";
  const uri = restore ? env.RESTORE_URI : env.BACKUP_URI;
  const name = restore ? env.RESTORE_DB : env.BACKUP_DB;
  if (!uri || !name || !["create", "schedule", "restore"].includes(action))
    throw new Error("Configuration required");
  const client = new mongoose.mongo.MongoClient(uri, {
    maxPoolSize: 3,
    serverSelectionTimeoutMS: 15000,
  });
  try {
    await client.connect();
    const db = client.db(name);
    return restore
      ? await (kind === "control" ? restoreControl : restoreBackup)(db, file, env.BACKUP_KEY)
      : await createBackup(db, env.BACKUP_DIR, env.BACKUP_KEY, kind);
  } finally {
    await client.close();
  }
}
do {
  try {
    const result = await run();
    console.log(
      "Verified",
      result.created.toISOString(),
      Object.keys(result.counts).length,
      "collections",
      Object.values(result.counts).reduce((a, b) => a + b, 0),
      "records",
      result.ageMinutes === undefined ? result.file || "" : result.ageMinutes + " minutes old",
    );
    if (result.reconciliation)
      console.log(
        "Reconciliation passed. Compare totals in the isolated database with the source ledger.",
      );
    if (action !== "schedule") break;
    await sleep(86400000);
  } catch (error) {
    // Driver errors may contain connection details or document values.
    console.error(
      "Backup operation failed.",
      error.name,
      "Check configuration, key, archive, database access and free space.",
    );
    if (action !== "schedule") {
      process.exitCode = 1;
      break;
    }
    await sleep(3600000);
  }
} while (action === "schedule");
