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
  await restoreBackup(target, file, key);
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
