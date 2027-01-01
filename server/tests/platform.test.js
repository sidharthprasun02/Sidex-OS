import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createBackup } from "../backup/archive.js";
import { migrate } from "../backup/migration.js";
import { beforeAll, afterAll, test, expect } from "@jest/globals";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { createApp } from "../app.js";
import { measurements } from "../services/diagnostics.js";
import { storage, requestTenant } from "../config/tenant.js";
import { allocate, validateBudget } from "../services/platformBudget.js";
import { platformIndexes } from "../routes/platform.js";
import { within, control, state, tenantConnection } from "../config/tenant.js";
import { randomToken } from "../services/session.js";
import { User } from "../models/User.js";
import { Department } from "../models/Academic.js";
import { Setup } from "../routes/setup.js";
const admin = "https://admin.example.test",
  one = "https://one.example.test",
  two = "https://two.example.test";
const password = randomToken(),
  email = "admin@example.test";
let db,
  app,
  token,
  a,
  b,
  txt = "";
const terms = {
  plan: "Starter",
  status: "active",
  studentLimit: 1,
  facultyLimit: 1,
  storageMB: 100,
  disabled: [],
  start: "2020-01-01",
  expiry: "2099-01-01",
  trial: null,
  grace: 7,
};
function call(origin, path, auth, body, method = body ? "post" : "get") {
  const agent = request(app);
  const r = agent[method]("/api/" + path).set("Origin", origin);
  if (auth) r.auth(auth, { type: "bearer" });
  if (body) r.send(body);
  return r;
}
const platform = (path, body, method) => call(admin, "platform" + path, token, body, method);
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri("sidex_control_test"), { autoIndex: false, autoCreate: false });
  await platformIndexes();
  const passwordHash = await bcrypt.hash(password, 5);
  app = createApp({
    MULTI_TENANT: true,
    PLATFORM_DATABASE_LIMIT: 3,
    PLATFORM_COLLECTION_LIMIT: 1000,
    PLATFORM_STORAGE_LIMIT_MB: 300,
    JWT_SECRET: randomToken(),
    PLATFORM_EMAIL: email,
    PLATFORM_PASSWORD_HASH: passwordHash,
    PLATFORM_ORIGIN: admin,
    PLATFORM_BASE: "example.test",
    PLATFORM_SECRET: randomToken(),
    lookupTxt: async () => [[txt]],
  });
  token = (await platform("/login", { email, password }).expect(200)).body.data.token;
  for (const slug of ["one", "two"]) {
    const id = (await platform("/institutions", { slug, name: slug, contract: terms }).expect(201))
      .body.data.id;
    const tenant = await control("institutions").findOne({ _id: id });
    await within(tenant, async () => {
      await User.create({
        email,
        passwordHash,
        role: "super_admin",
        name: slug,
        mustChangePassword: false,
      });
      await Setup.create({ _id: "institution", name: slug });
      await Department.create({ name: slug, code: "CS" });
    });
  }
  a = (await call(one, "auth/login", null, { email, password }).expect(200)).body.data.accessToken;
  b = (await call(two, "auth/login", null, { email, password }).expect(200)).body.data.accessToken;
}, 90000);
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
test("register quota is checked before mutations, independently per institution", async () => {
  const tenants = control("institutions");
  const first = await tenants.findOne({ domain: "one.example.test" });
  const filter = { _id: first._id };
  const tenantDb = (await tenantConnection(first._id)).db;
  const snapshot = async () =>
    Promise.all(
      ["erp_attendance", "erp_registerclock", "erp_registerchange", "erp_audit"].map((name) =>
        tenantDb.collection(name).countDocuments(),
      ),
    );
  const before = await snapshot();
  try {
    await tenants.updateOne(filter, { $set: { storageMB: 0 } });
    const [denial, other] = await Promise.all([
      call(one, "attendance", a, {}).expect(409),
      call(two, "attendance", b, {}),
    ]);
    expect(denial.body.error.message).toMatch(/Storage limit/);
    expect([400, 403]).toContain(other.status);
    await call(one, "attendance/", a, {}).expect(409);
    expect(await snapshot()).toEqual(before);
  } finally {
    await tenants.updateOne(filter, { $set: { storageMB: first.storageMB } });
  }
  const allowed = await call(one, "attendance", a, {});
  expect([400, 403]).toContain(allowed.status);
});
test("a failed quota lookup blocks the attendance path and is not cached",async()=>{
 const tenant=await control("institutions").findOne({domain:"one.example.test"});
 const database=(await tenantConnection(tenant._id)).db;
 const stats=database.stats;
 try{
   database.stats=async()=>{throw Error("simulated measurement outage")};
   const response=await call(one,"attendance",a,{}).expect(503);
   expect(response.body.error.message).toMatch(/Storage usage unavailable/);
   await call(one,"attendance",b,{}).expect(401);
 }finally{
   database.stats=stats;
 }
 const recovered=await call(one,"attendance",a,{});
 expect([400,403]).toContain(recovered.status);
});
test("directory lookups share only in-flight work and observe a suspension on the next request", async () => {
  const req = () => ({ get: () => one });
  const first = req();
  expect(requestTenant(first)).toBe(requestTenant(first));
  const [left, right] = await Promise.all([requestTenant(first), requestTenant(req())]);
  left.disabled.push("support");
  expect(right.disabled).toEqual([]);
  const tenants = control("institutions");
  const filter = { _id: right._id };
  try {
    await tenants.updateOne(filter, { $set: { status: "suspended" } });
    await Promise.all(
      Array.from({ length: 24 }, (_, i) =>
        i % 2
          ? call(one, "departments", a).expect(403)
          : call(two, "departments", b).expect("Access-Control-Allow-Origin", two).expect(200),
      ),
    );
  } finally {
    await tenants.updateOne(filter, { $set: { status: right.status } });
  }
  await call(one, "departments", a).expect(200);
});
test("parallel queries, joins, sessions and writes stay within the campus", async () => {
  const tenants = await Promise.all(
    ["one", "two"].map((name) =>
      control("institutions").findOne({ domain: name + ".example.test" }),
    ),
  );
  const [first, second] = await Promise.all(
    tenants.map((t) => within(t, async () => measurements())),
  );
  expect(first).not.toBe(second);
  const before = [first.completed, second.completed];
  const batches = await Promise.all(
    [one, two, one, two].map((o, i) => call(o, "departments", i % 2 ? b : a).expect(200)),
  );
  expect([first.completed, second.completed]).toEqual(before.map((n) => n + 2));
  expect(batches.map((r) => r.body.data.items[0].name)).toEqual(["one", "two", "one", "two"]);
  await call(two, "departments", a).expect(401);
  expect(() => User.find()).toThrow("Institution context required.");
  const cookie = (await call(one, "auth/login", null, { email, password }).expect(200)).headers[
    "set-cookie"
  ][0].split(";")[0];
  await request(app)
    .post("/api/auth/refresh")
    .set("Origin", two)
    .set("Cookie", cookie)
    .send({})
    .expect(401);
  await request(app)
    .post("/api/auth/refresh")
    .set("Origin", one)
    .set("Cookie", cookie)
    .send({})
    .expect(200);
  await call(one, "departments", a, { code: "XX", name: "Extra", institution: "other" }).expect(
    400,
  );
  expect((await call(one, "public/branding").expect(200)).body.data.name).toBe("one");
  expect((await call(two, "public/branding").expect(200)).body.data.name).toBe("two");
  await call(two, "fees/report", a).expect(401);
  await call(two, "documents", a).expect(401);
  await call(one, "dashboard", a).expect(200);
  await call(one, "departments", token).expect(401);
  await call(admin, "platform", a).expect(401);
  await call(one, "platform", token).expect(403);
  await call("https://unknown.example.test", "public/branding").expect(403);
  await call(one, "programs", a, {
    name: "Physics",
    code: "PHY",
    semesters: 6,
    department: batches[0].body.data.items[0]._id,
  }).expect(201);
  expect((await call(one, "programs", a).expect(200)).body.data.items[0].department.name).toBe(
    "one",
  );
  expect((await call(two, "programs", b).expect(200)).body.data.total).toBe(0);
  expect((await call(one, "audit", a).expect(200)).body.data.total).toBeGreaterThan(0);
  expect((await call(two, "audit", b).expect(200)).body.data.total).toBe(0);
  const student = {
    name: "Learner",
    role: "student",
    email: "learner@example.test",
    department: batches[0].body.data.items[0]._id,
  };
  await call(one, "users", a, student).expect(201);
  await call(one, "users", a, { ...student, email: "other@example.test" }).expect(409);
  const tenant = await control("institutions").findOne({ domain: "one.example.test" });
  expect(
    (await (await tenantConnection(tenant._id)).model("User").listIndexes()).some(
      (i) => i.unique && i.key.email,
    ),
  ).toBe(true);
});
test("verified domains, entitlements, renewal, billing, support and suspension", async () => {
  const t = await control("institutions").findOne({ domain: "two.example.test" }),
    path = "/" + t._id;
  const domain = "college.customer.test";
  const challenge = (await platform(path + "/domain", { domain }).expect(200)).body.data;
  await platform(path + "/verify", {}).expect(409);
  await call("https://" + domain, "auth/me", b).expect(403);
  txt = challenge.token;
  await platform(path + "/verify", {}).expect(200);
  await call("https://" + domain, "auth/me", b).expect(200);
  const info = (await platform("").expect(200)).body.data.items.find((i) => i._id === t._id);
  await platform(
    path,
    { revision: info.revision, contract: { ...terms, status: "read-only", disabled: ["campus"] } },
    "patch",
  ).expect(200);
  await call(two, "departments", b).expect(200);
  await call(two, "campus", b).expect(403);
  await call(two, "departments", b, { code: "X", name: "New" }).expect(403);
  await call(two, "platform-support", b, { subject: "Renew access" }).expect(201);
  await platform(path + "/billing", {
    reference: "abc",
    amount: 100,
    kind: "Invoice",
    currency: "INR",
  }).expect(201);
  const usage = (await platform(path + "/usage").expect(200)).body.data;
  expect(usage.bytes).toBe(usage.dataBytes + usage.indexBytes);
  expect(usage.collections).toBeGreaterThan(1);
  expect(usage.storageWarning).toBe(false);
  await platform(
    path,
    { revision: info.revision + 1, contract: { ...terms, status: "suspended" } },
    "patch",
  ).expect(200);
  await call(two, "auth/me", b).expect(403);
  expect(state({ ...terms, expiry: "2026-01-01" }, "2026-01-05")).toBe("grace");
  expect(state({ ...terms, expiry: "2026-01-01" }, "2026-01-09")).toBe("read-only");
});

test("verified migration is opt-in, repeatable and retains both databases on rollback", async () => {
  const platform = mongoose.connection.db,
    source = platform.client.db("legacy"),
    id = new mongoose.Types.ObjectId().toString();
  const folder = await mkdtemp(join(tmpdir(), "sidex-local-"));
  const key = randomToken();
  try {
    await source
      .collection("erp_users")
      .insertOne({ email, role: "super_admin", active: true, passwordHash: "fixture" });
    await source.collection("portalsetups").insertOne({ _id: "institution", name: "Legacy" });
    const { file } = await createBackup(source, folder, key);
    const params = {
      source,
      platform,
      id,
      key,
      file,
      config: { PLATFORM_BASE: "example.test" },
      definition: { name: "Legacy", slug: "legacy", contract: terms },
    };
    expect((await migrate(params)).counts.portalsetups).toBe(1);
    expect(await control("institutions").findOne({ _id: id })).toBeNull();
    await expect(migrate({ ...params, key: randomToken() })).rejects.toThrow();
    await source.collection("erp_users").updateOne({ email }, { $set: { active: false } });
    await expect(migrate(params)).rejects.toThrow();
    await source.collection("erp_users").updateOne({ email }, { $set: { active: true } });
    const result = await migrate({ ...params, mode: "apply" });
    expect(result.counts).toEqual(result.restored);
    expect((await migrate({ ...params, mode: "apply" })).alreadyRegistered).toBe(true);
    await migrate({ ...params, mode: "rollback" });
    expect(await source.collection("erp_users").countDocuments()).toBe(1);
    expect(
      await platform.client
        .db("sidex_" + id)
        .collection("erp_users")
        .countDocuments(),
    ).toBe(1);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("managed budgets reject excess provisioning and fail closed on unknown capacity", async () => {
  expect(() => validateBudget({ PLATFORM_DATABASE_LIMIT: 1 })).toThrow("all three");
  await platform("/institutions", { slug: "extra", name: "Extra", contract: terms }).expect(409);
  expect(await control("institutions").findOne({ domain: "extra.example.test" })).toBeNull();
  const limits = {
    PLATFORM_DATABASE_LIMIT: 100,
    PLATFORM_COLLECTION_LIMIT: 1,
    PLATFORM_STORAGE_LIMIT_MB: 10000,
  };
  const roomy = { ...limits, PLATFORM_COLLECTION_LIMIT: 10000 };
  await allocate(roomy, terms, async () => {
    await expect(allocate(roomy, terms, async () => true)).rejects.toThrow(
      "capacity check is running",
    );
  });
  const deny = () => {
    throw Error("unexpected allocation");
  };
  await expect(allocate(limits, terms, deny)).rejects.toThrow("collection budget");
  await expect(
    allocate(
      { ...limits, PLATFORM_COLLECTION_LIMIT: 10000, PLATFORM_STORAGE_LIMIT_MB: 1 },
      terms,
      deny,
    ),
  ).rejects.toThrow("storage budget");
  expect(await control("capacity").countDocuments()).toBe(0);
  let calls = 0;
  const fake = {
    stats: async () => {
      calls++;
      return { dataSize: 0, indexSize: 4, collections: 1 };
    },
  };
  await Promise.all([storage(fake), storage(fake)]);
  expect(calls).toBe(1);
  await storage(fake);
  expect(calls).toBe(2);
  await expect(storage({ stats: async () => ({ dataSize: 0 }) })).rejects.toThrow("unavailable");
});
