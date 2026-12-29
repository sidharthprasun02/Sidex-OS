import { beforeAll, afterAll, test, expect } from "@jest/globals";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initAcademic } from "../models/Academic.js";
import { User } from "../models/User.js";
import {
  createBackup,
  restoreControl,
  reconcileRestore,
  restoreInstitution,
  restoreBackup,
  inspectBackup,
  checkLatest,
  verifyBatch,
} from "../backup/archive.js";
const key = randomBytes(32).toString("hex");
let db, client, folder, source, file;
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri("campus"));
  await initAcademic();
  client = mongoose.connection.getClient();
  source = client.db("campus");
  folder = await mkdtemp(join(tmpdir(), "campus-recovery-"));
  const account = await User.create({
    name: "Example",
    email: "demo@college.test",
    role: "student",
    passwordHash: "fixture",
    resetHash: "invalid",
    resetExpires: new Date(),
    resetRequestedAt: new Date(),
  });
  await source
    .collection("erp_appointments")
    .insertOne({ student: account._id, state: "Booked", start: new Date("2030-01-01") });
  const receipt = new mongoose.Types.ObjectId();
  await source.collection("erp_invoice").insertOne({
    student: account._id,
    amount: 10000,
    paid: 3000,
    aid: 1200,
    payments: [{ _id: receipt, amount: 4000 }],
    reversals: [
      { payment: receipt, amount: 1000, status: "Approved" },
      { payment: receipt, amount: 200, status: "Pending" },
    ],
  });
  await source.collection("erp_sessions").insertOne({ user: account._id });
  await source.collection("unrelated").insertOne({ name: "skip this" });
  await source.collection("erp_audit").insertMany(
    Array.from({ length: 225 }, (_, i) => ({
      actor: account._id,
      createdAt: new Date(),
      count: i,
      name: randomBytes(450).toString("hex"),
    })),
  );
  file = (await createBackup(source, folder, key)).file;
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
  if (folder) await rm(folder, { recursive: true, force: true });
});
test("verified restore retains BSON, indexes and references and excludes transient credentials", async () => {
  const check = await inspectBackup(file, key);
  expect(check.counts.erp_users).toBe(1);
  expect(check.counts.erp_audit).toBe(225);
  expect(check.counts).not.toHaveProperty("erp_sessions");
  expect(check.counts).not.toHaveProperty("unrelated");
  const target = client.db("erp_restore_test");
  const { reconciliation } = await restoreBackup(target, file, key);
  expect(reconciliation).toEqual({ billed: "10000", collected: "3000", aid: "1200", due: "5800" });
  await target.collection("erp_invoice").updateOne({}, { $inc: { paid: 1 } });
  await expect(reconcileRestore(target)).rejects.toThrow("Invoice balance mismatch");
  const person = await target.collection("erp_users").findOne();
  expect(person.resetHash).toBeUndefined();
  expect(person.resetExpires).toBeUndefined();
  expect(person.resetRequestedAt).toBeUndefined();
  expect(person.createdAt).toBeInstanceOf(Date);
  expect(person.passwordHash).toBe("fixture");
  expect(await target.collection("erp_audit").countDocuments({ actor: person._id })).toBe(225);
  expect(
    (await target.collection("erp_users").indexes()).some((i) => i.unique && i.key.email === 1),
  ).toBe(true);
  await expect(restoreBackup(target, file, key)).rejects.toThrow("empty database");
  await expect(restoreBackup(source, file, key)).rejects.toThrow("erp_restore_");
});
test("latest check verifies freshness and ignores partial archives", async () => {
  const result = await checkLatest(folder, key);
  expect(result.counts.erp_audit).toBe(225);
  await writeFile(file + ".partial", "incomplete");
  await expect(checkLatest(folder, key, 24, +result.created + 86400001)).rejects.toThrow(
    "freshness",
  );
  await expect(checkLatest(folder, key, 0)).rejects.toThrow();
  const empty = await mkdtemp(join(folder, "empty-"));
  await expect(checkLatest(empty, key)).rejects.toThrow("No complete");
  await writeFile(
    join(empty, "campus-2099-01-01T00-00-00.000Z-00000000-0000-0000-0000-000000000000.campusbak"),
    "bad",
  );
  await expect(checkLatest(empty, key)).rejects.toThrow();
});
test("restored content check catches changes even when counts match", async () => {
  const collection = client.db("erp_restore_compare").collection("erp_audit");
  const row = { _id: new mongoose.Types.ObjectId(), label: "expected" };
  await collection.insertOne({ ...row, label: "different" });
  await expect(verifyBatch(collection, [row])).rejects.toThrow("content mismatch");
});
test("tampering, wrong keys and truncated archives are rejected before any writes", async () => {
  const data = await readFile(file);
  const bad = join(folder, "bad.campusbak");
  const target = client.db("erp_restore_bad");
  await expect(inspectBackup(file, randomBytes(32).toString("hex"))).rejects.toThrow();
  data[40] ^= 1;
  await writeFile(bad, data);
  await expect(restoreBackup(target, bad, key)).rejects.toThrow();
  await writeFile(bad, data.subarray(0, 30));
  await expect(restoreBackup(target, bad, key)).rejects.toThrow();
  expect(await target.listCollections().toArray()).toEqual([]);
});

test("disposable institutional restore preserves appointment references and refuses occupied targets", async () => {
  const tenant = client.db("sidex_" + new mongoose.Types.ObjectId());
  await restoreInstitution(tenant, file, key);
  const student = await tenant.collection("erp_users").findOne();
  expect(
    (await tenant.collection("erp_appointments").findOne({ student: student._id })).state,
  ).toBe("Booked");
  expect(await tenant.collection("erp_sessions").countDocuments()).toBe(0);
  await expect(restoreInstitution(tenant, file, key)).rejects.toThrow("empty database");
});

test("platform recovery isolates control records, checks domain indexes and reconciles billing by currency", async () => {
  const db = client.db("sidex_control_fixture");
  const institution = new mongoose.Types.ObjectId().toString();
  await db
    .collection("platform_institutions")
    .createIndex({ verified: 1 }, { unique: true, sparse: true });
  await db
    .collection("platform_institutions")
    .insertOne({ _id: institution, domain: "demo.test", challenge: { token: "temporary" } });
  await db.collection("platform_events").insertOne({ action: "Signed in", institution: null });
  await db.collection("platform_tickets").insertOne({ institution, subject: "Test" });
  await db.collection("platform_billing").insertMany([
    { institution, kind: "Invoice", currency: "INR", amount: 500 },
    { institution, kind: "Payment", currency: "USD", amount: 200 },
  ]);
  await db.collection("erp_users").insertOne({ name: "unrelated" });
  const archive = await createBackup(db, folder, key, "control");
  expect(archive.counts.erp_users).toBeUndefined();
  expect((await checkLatest(folder, key, 36, Date.now(), "control")).counts.platform_billing).toBe(
    2,
  );
  expect((await checkLatest(folder, key)).counts.erp_users).toBe(1);
  const target = client.db("control_restore_drill");
  await expect(restoreControl(db, archive.file, key)).rejects.toThrow("control_restore_");
  await expect(restoreControl(target, file, key)).rejects.toThrow();
  await expect(restoreBackup(client.db("erp_restore_mixed"), archive.file, key)).rejects.toThrow();
  expect(await target.listCollections().toArray()).toEqual([]);
  const result = await restoreControl(target, archive.file, key);
  expect(result.reconciliation).toEqual({ "INR Invoice": "500", "USD Payment": "200" });
  expect((await target.collection("platform_institutions").findOne()).challenge).toBeUndefined();
  await target.collection("platform_tickets").insertOne({ institution: "missing" });
  await expect(reconcileRestore(target, "control")).rejects.toThrow("Unresolved institution");
  await expect(restoreControl(target, archive.file, key)).rejects.toThrow("empty database");
});
