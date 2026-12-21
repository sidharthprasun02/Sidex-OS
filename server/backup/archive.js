import { randomBytes, randomUUID, createCipheriv, createDecipheriv } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, stat, appendFile, rename, unlink, readdir } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { createGzip, createGunzip } from "node:zlib";
import mongoose from "mongoose";

const { BSON } = mongoose.mongo;
const magic = Buffer.from("CAMPUS01");
const headerLength = magic.length + 12;
const tagLength = 16;
const limit = 640 * 1024 * 1024;
const allowed = (name) =>
  (/^erp_[a-z_]+$/.test(name) && !["erp_sessions", "erp_registry_lock"].includes(name)) ||
  [
    "portalsetups",
    "academicruleversions",
    "lessons",
    "lessonattempts",
    "campus_push_devices",
  ].includes(name);
function check(condition, message = "Invalid backup") {
  if (!condition) throw new Error(message);
}
export function backupKey(key) {
  check(
    typeof key === "string" && /^[a-f0-9]{64}$/i.test(key),
    "BACKUP_KEY must be 32 random bytes in hex.",
  );
  return Buffer.from(key, "hex");
}
async function* snapshot(db) {
  const collections = await db
    .listCollections({ type: "collection" }, { nameOnly: true })
    .toArray();
  const names = collections
    .map((c) => c.name)
    .filter(allowed)
    .sort();
  check(names.includes("erp_users"), "ERP database not found.");
  const indexes = {};
  for (const name of names) {
    const metadata = await db.collection(name).listIndexes().toArray();
    indexes[name] = metadata
      .filter((index) => index.name !== "_id_")
      .map((index) => {
        const options = {};
        for (const key of [
          "key",
          "name",
          "unique",
          "sparse",
          "partialFilterExpression",
          "collation",
          "expireAfterSeconds",
        ])
          if (index[key] !== undefined) options[key] = index[key];
        if (options.collation) delete options.collation.version;
        return options;
      });
  }
  yield BSON.serialize({ type: "manifest", created: new Date(), indexes });
  const session = db.client.startSession({ snapshot: true });
  try {
    for (const name of names) {
      const projection =
        name === "erp_users" ? { resetHash: 0, resetExpires: 0, resetRequestedAt: 0 } : undefined;
      for await (const document of db
        .collection(name)
        .find({}, { session, projection, batchSize: 100, promoteValues: false })) {
        yield BSON.serialize({ type: "row", name, document });
      }
    }
  } finally {
    await session.endSession();
  }
}
export async function createBackup(db, folder, key) {
  const encryptionKey = backupKey(key);
  check(isAbsolute(folder), "Set an absolute backup directory.");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(
    folder,
    "campus-" + new Date().toISOString().replaceAll(":", "-") + "-" + randomUUID() + ".campusbak",
  );
  const partial = file + ".partial";
  const iv = randomBytes(12);
  const header = Buffer.concat([magic, iv]);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  cipher.setAAD(header);
  try {
    await pipeline(
      snapshot(db),
      createGzip(),
      cipher,
      async function* (source) {
        yield header;
        yield* source;
      },
      createWriteStream(partial, { flags: "wx", mode: 0o600 }),
    );
    await appendFile(partial, cipher.getAuthTag());
    const result = await inspectBackup(partial, key);
    await rename(partial, file);
    return { file, ...result };
  } catch (error) {
    await unlink(partial).catch(() => {});
    throw error;
  }
}

// Authenticate the complete encrypted buffer before decoding any BSON. Keeping the
// ciphertext in memory lets restore replay the exact bytes that passed validation.
async function load(file, key) {
  const k = backupKey(key);
  check((await stat(file)).size <= limit, "Archive exceeds the restore memory limit.");
  const data = await readFile(file);
  check(data.length > headerLength + tagLength && data.subarray(0, magic.length).equals(magic));
  function decrypt() {
    const d = createDecipheriv("aes-256-gcm", k, data.subarray(magic.length, headerLength));
    d.setAAD(data.subarray(0, headerLength));
    d.setAuthTag(data.subarray(-tagLength));
    return d;
  }
  function* chunks() {
    const end = data.length - tagLength;
    for (let offset = headerLength; offset < end; offset += 65536)
      yield data.subarray(offset, Math.min(end, offset + 65536));
  }
  const auth = decrypt();
  for (const chunk of chunks()) auth.update(chunk);
  auth.final();
  return async function* frames() {
    let pending = Buffer.alloc(0);
    const stream = Readable.from(chunks()).compose(decrypt()).compose(createGunzip());
    for await (const part of stream) {
      pending = pending.length ? Buffer.concat([pending, part]) : part;
      while (pending.length >= 4) {
        const size = pending.readInt32LE();
        check(size >= 5 && size <= 17 * 1024 * 1024);
        if (pending.length < size) break;
        const bytes = pending.subarray(0, size);
        const item = BSON.deserialize(bytes);
        if (item.type === "row")
          item.document = BSON.deserialize(bytes, { promoteValues: false }).document;
        yield item;
        pending = pending.subarray(size);
      }
    }
    check(!pending.length);
  };
}

async function validate(frames) {
  let manifest;
  const counts = {};
  for await (const item of frames()) {
    if (!manifest) {
      check(item.type === "manifest" && item.created instanceof Date && item.indexes?.erp_users);
      manifest = item;
      for (const [name, indexes] of Object.entries(item.indexes)) {
        check(allowed(name) && Array.isArray(indexes));
        counts[name] = 0;
      }
    } else {
      check(item.type === "row" && Object.hasOwn(counts, item.name) && item.document?._id != null);
      counts[item.name]++;
    }
  }
  check(manifest && counts.erp_users > 0, "No ERP accounts found in backup.");
  return { counts, created: manifest.created };
}
export async function inspectBackup(file, key) {
  return validate(await load(file, key));
}
export async function checkLatest(folder, key, maxHours = 36, now = Date.now()) {
  check(
    isAbsolute(folder) && Number.isInteger(maxHours) && maxHours >= 1 && maxHours <= 8760,
    "Invalid backup check configuration.",
  );
  const names = (await readdir(folder, { withFileTypes: true }))
    .filter(
      (e) =>
        e.isFile() &&
        /^campus-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[a-f0-9-]{36}\.campusbak$/.test(e.name),
    )
    .map((e) => e.name)
    .sort();
  check(names.length, "No complete backup found.");
  const result = await inspectBackup(join(folder, names.at(-1)), key);
  const age = now - result.created.getTime();
  check(age >= -300000 && age <= maxHours * 3600000, "Backup outside freshness window.");
  return { ...result, ageMinutes: Math.max(0, Math.floor(age / 60000)) };
}

// Read back each batch with BSON types preserved. Compare by ID, independent of cursor order.
export async function verifyBatch(collection, records, projection) {
  const expected = new Map(
    records.map((r) => [BSON.serialize({ _id: r._id }).toString("hex"), BSON.serialize(r)]),
  );
  for await (const r of collection.find(
    { _id: { $in: records.map((r) => r._id) } },
    { promoteValues: false, projection },
  )) {
    const id = BSON.serialize({ _id: r._id }).toString("hex");
    check(expected.get(id)?.equals(BSON.serialize(r)), "Restored content mismatch.");
    expected.delete(id);
  }
  check(!expected.size, "Missing restored records.");
}

export async function restoreBackup(db, file, key) {
  check(/^erp_restore_[a-z0-9_]{1,45}$/.test(db.databaseName), "Use a new erp_restore_ database.");
  return restoreEmpty(db, file, key);
}
export async function restoreInstitution(db, file, key) {
  check(/^sidex_[a-f0-9]{24}$/.test(db.databaseName));
  return restoreEmpty(db, file, key);
}
async function restoreEmpty(db, file, key) {
  const frames = await load(file, key);
  const result = await validate(frames);
  check(
    !(await db.listCollections({}, { nameOnly: true }).hasNext()),
    "Restore requires an empty database.",
  );
  let name,
    batch = [];
  async function flush() {
    if (batch.length) {
      const collection = db.collection(name);
      await collection.insertMany(batch, { ordered: true });
      await verifyBatch(collection, batch);
    }
    batch = [];
  }
  for await (const item of frames()) {
    if (item.type === "manifest") {
      for (const [collection, indexes] of Object.entries(item.indexes)) {
        const target = await db.createCollection(collection);
        if (indexes.length) await target.createIndexes(indexes);
      }
      continue;
    }
    if (name !== item.name || batch.length >= 100) await flush();
    name = item.name;
    batch.push(item.document);
  }
  await flush();
  for (const [collection, count] of Object.entries(result.counts)) {
    check((await db.collection(collection).countDocuments()) === count, "Restored count mismatch.");
  }
  return result;
}

export async function verifySource(db, file, key) {
  const frames = await load(file, key);
  const { counts, created } = await validate(frames);
  check(
    Date.now() - created.getTime() < 86400000 && created.getTime() <= Date.now() + 300000,
    "Use a fresh backup.",
  );
  const names = (
    await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray()
  ).map((r) => r.name);
  for (const name of names) {
    if (
      ["erp_sessions", "erp_registry_lock", "campus_scan_tickets"].includes(name) ||
      name.startsWith("system.")
    )
      continue;
    check(allowed(name) && Object.hasOwn(counts, name), "Backup coverage mismatch.");
  }
  for (const [name, count] of Object.entries(counts))
    check(
      names.includes(name) && (await db.collection(name).countDocuments()) === count,
      "Source count mismatch.",
    );
  let name,
    batch = [];
  async function flush() {
    if (batch.length)
      await verifyBatch(
        db.collection(name),
        batch,
        name === "erp_users" ? { resetHash: 0, resetExpires: 0, resetRequestedAt: 0 } : undefined,
      );
    batch = [];
  }
  for await (const item of frames()) {
    if (item.type !== "row") continue;
    if (item.name !== name || batch.length >= 100) await flush();
    name = item.name;
    batch.push(item.document);
  }
  await flush();
  return counts;
}
