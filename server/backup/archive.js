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
const controlNames = new Set([
  "platform_institutions",
  "platform_billing",
  "platform_tickets",
  "platform_events",
]);
function profile(kind) {
  check(kind === "tenant" || kind === "control", "Unknown archive type.");
  return kind === "control"
    ? { root: "platform_institutions", accept: (name) => controlNames.has(name), prefix: "control" }
    : { root: "erp_users", accept: allowed, prefix: "campus" };
}
async function* snapshot(db, kind) {
  const { root, accept } = profile(kind);
  const collections = await db
    .listCollections({ type: "collection" }, { nameOnly: true })
    .toArray();
  const names = collections
    .map((c) => c.name)
    .filter(accept)
    .sort();
  check(names.includes(root), "ERP database not found.");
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
  yield BSON.serialize({ type: "manifest", kind, created: new Date(), indexes });
  const session = db.client.startSession({ snapshot: true });
  try {
    for (const name of names) {
      const projection =
        name === "platform_institutions"
          ? { challenge: 0 }
          : name === "erp_users"
            ? { resetHash: 0, resetExpires: 0, resetRequestedAt: 0 }
            : undefined;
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
export async function createBackup(db, folder, key, kind = "tenant") {
  const { prefix } = profile(kind);
  const encryptionKey = backupKey(key);
  check(isAbsolute(folder), "Set an absolute backup directory.");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(
    folder,
    prefix +
      "-" +
      new Date().toISOString().replaceAll(":", "-") +
      "-" +
      randomUUID() +
      ".campusbak",
  );
  const partial = file + ".partial";
  const iv = randomBytes(12);
  const header = Buffer.concat([magic, iv]);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  cipher.setAAD(header);
  try {
    await pipeline(
      snapshot(db, kind),
      createGzip(),
      cipher,
      async function* (source) {
        yield header;
        yield* source;
      },
      createWriteStream(partial, { flags: "wx", mode: 0o600 }),
    );
    await appendFile(partial, cipher.getAuthTag());
    const result = await inspectBackup(partial, key, kind);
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

async function validate(frames, kind = "tenant") {
  const { root } = profile(kind);
  let manifest;
  const counts = {};
  for await (const item of frames()) {
    if (!manifest) {
      // Fully consume the authenticated stream before rejecting a mismatched destination.
      const source = profile(item.kind ?? "tenant");
      check(
        item.type === "manifest" && item.created instanceof Date && item.indexes?.[source.root],
      );
      manifest = item;
      for (const [name, indexes] of Object.entries(item.indexes)) {
        check(source.accept(name) && Array.isArray(indexes));
        counts[name] = 0;
      }
    } else {
      check(item.type === "row" && Object.hasOwn(counts, item.name) && item.document?._id != null);
      counts[item.name]++;
    }
  }
  check((manifest?.kind ?? "tenant") === kind, "Archive kind does not match destination.");
  check(manifest && counts[root] > 0, "Missing root records in backup.");
  return { counts, created: manifest.created };
}
export async function inspectBackup(file, key, kind = "tenant") {
  return validate(await load(file, key), kind);
}
export async function checkLatest(folder, key, maxHours = 36, now = Date.now(), kind = "tenant") {
  const { prefix } = profile(kind);
  check(
    isAbsolute(folder) && Number.isInteger(maxHours) && maxHours >= 1 && maxHours <= 8760,
    "Invalid backup check configuration.",
  );
  const names = (await readdir(folder, { withFileTypes: true }))
    .filter(
      (e) =>
        e.isFile() &&
        e.name.startsWith(prefix + "-") &&
        /^(?:campus|control)-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[a-f0-9-]{36}\.campusbak$/.test(
          e.name,
        ),
    )
    .map((e) => e.name)
    .sort();
  check(names.length, "No complete backup found.");
  const result = await inspectBackup(join(folder, names.at(-1)), key, kind);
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
export async function restoreControl(db, file, key) {
  check(
    /^control_restore_[a-z0-9_]{1,45}$/.test(db.databaseName),
    "Use a new control_restore_ database.",
  );
  return restoreEmpty(db, file, key, "control");
}
async function restoreEmpty(db, file, key, kind = "tenant") {
  const frames = await load(file, key);
  const result = await validate(frames, kind);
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
        if (indexes.length) {
          await target.createIndexes(indexes);
          const actual = await target.listIndexes().toArray();
          for (const spec of indexes) {
            const saved = actual.find((i) => i.name === spec.name);
            check(
              saved &&
                Object.entries(spec).every(([field, value]) => {
                  const stored = saved[field];
                  if (field === "collation" && stored) delete stored.version;
                  return BSON.serialize({ value: stored }).equals(BSON.serialize({ value }));
                }),
              "Restored index mismatch.",
            );
          }
        }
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
  result.reconciliation = await reconcileRestore(db, kind);
  return result;
}

// Run only against isolated copies. Never repair a ledger during a recovery check.
export async function reconcileRestore(db, kind = "tenant") {
  profile(kind);
  if (kind === "control") {
    const totals = new Map();
    for (const name of ["platform_events", "platform_tickets", "platform_billing"]) {
      const records = db.collection(name).aggregate([
        {
          $lookup: {
            from: "platform_institutions",
            localField: "institution",
            foreignField: "_id",
            as: "parent",
          },
        },
        {
          $project: {
            found: { $size: "$parent" },
            institution: 1,
            action: 1,
            amount: 1,
            currency: 1,
            kind: 1,
          },
        },
      ]);
      for await (const row of records) {
        if (name === "platform_events" && row.institution == null && row.action === "Signed in")
          continue;
        check(row.found === 1, "Unresolved institution reference.");
        if (name !== "platform_billing") continue;
        check(
          Number.isSafeInteger(row.amount) &&
            row.amount > 0 &&
            /^[A-Z]{3}$/.test(row.currency) &&
            ["Invoice", "Credit", "Payment"].includes(row.kind),
          "Invalid platform ledger.",
        );
        const group = row.currency + " " + row.kind;
        totals.set(group, (totals.get(group) ?? 0n) + BigInt(row.amount));
      }
    }
    return Object.fromEntries([...totals].map(([k, v]) => [k, String(v)]));
  }
  const invoices = db
    .collection("erp_invoice")
    .aggregate([
      { $lookup: { from: "erp_users", localField: "student", foreignField: "_id", as: "owner" } },
      { $project: { role: "$owner.role", amount: 1, paid: 1, aid: 1, payments: 1, reversals: 1 } },
    ]);
  let billed = 0n,
    collected = 0n,
    aid = 0n;
  for await (const row of invoices) {
    check(row.role.length === 1 && row.role[0] === "student", "Missing invoice student.");
    const payments = new Map();
    for (const payment of row.payments ?? []) {
      const id = String(payment._id);
      check(
        payment._id &&
          !payments.has(id) &&
          Number.isSafeInteger(payment.amount) &&
          payment.amount > 0,
        "Invalid receipt.",
      );
      payments.set(id, payment.amount);
    }
    for (const reversal of row.reversals ?? []) {
      check(
        ["Pending", "Approved", "Rejected"].includes(reversal.status) &&
          payments.has(String(reversal.payment)) &&
          Number.isSafeInteger(reversal.amount) &&
          reversal.amount > 0,
        "Invalid reversal.",
      );
      if (reversal.status !== "Approved") continue;
      const id = String(reversal.payment);
      const remaining = payments.get(id) - reversal.amount;
      check(remaining >= 0, "Over-reversed receipt.");
      payments.set(id, remaining);
    }
    const net = [...payments.values()].reduce((sum, amount) => sum + BigInt(amount), 0n);
    check(
      [row.amount, row.paid ?? 0, row.aid ?? 0].every((n) => Number.isSafeInteger(n) && n >= 0) &&
        net === BigInt(row.paid ?? 0) &&
        net + BigInt(row.aid ?? 0) <= BigInt(row.amount),
      "Invoice balance mismatch.",
    );
    billed += BigInt(row.amount);
    collected += net;
    aid += BigInt(row.aid ?? 0);
  }
  return {
    billed: String(billed),
    collected: String(collected),
    aid: String(aid),
    due: String(billed - collected - aid),
  };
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
