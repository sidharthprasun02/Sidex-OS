import "dotenv/config";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { migrate } from "./migration.js";
import { config } from "../config/env.js";
const settings = config(),
  env = process.env;
const [mode = "dry-run", path] = process.argv.slice(2);
if (!settings.MULTI_TENANT || !env.BACKUP_URI || !env.BACKUP_DB || !path || env.RENDER)
  throw Error("Use a private operator terminal and explicit source and configuration.");
const src = new mongoose.mongo.MongoClient(env.BACKUP_URI),
  dst = new mongoose.mongo.MongoClient(settings.MONGODB_URI);
try {
  const { id, ...definition } = JSON.parse(await readFile(path, "utf8"));
  if (mode !== "dry-run" && env.CONFIRM_INSTITUTION !== id) throw Error("Confirm target ID");
  const result = await migrate({
    source: src.db(env.BACKUP_DB),
    platform: dst.db(),
    file: env.BACKUP_FILE,
    key: env.BACKUP_KEY,
    config: settings,
    id,
    definition,
    mode,
  });
  console.log(JSON.stringify(result));
} catch (e) {
  console.error(
    "Migration stopped.",
    e.name,
    "Check configuration, backup coverage, count parity and destination.",
  );
  process.exitCode = 1;
} finally {
  await src.close();
  await dst.close();
}
