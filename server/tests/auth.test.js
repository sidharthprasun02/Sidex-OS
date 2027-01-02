import { beforeAll, afterAll, test, expect, jest } from "@jest/globals";
import jwt from "jsonwebtoken";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { backupState, logRequest } from "../services/diagnostics.js";
import { createApp } from "../app.js";
import { User } from "../models/User.js";
import { hash, randomToken } from "../services/session.js";
import { rowScope, checkPermission, authorize } from "../middleware/auth.js";
import { roles, can } from "../config/permissions.js";
const origin = "https://campus.example";
const app = createApp({ CLIENT_ORIGIN: origin, JWT_SECRET: randomToken(), production: true });
const password = "A temporary password";
const login = (role) => post("/login", { email: role + "@campus.test", password });
const post = (path, data = {}, cookie = "") =>
  request(app)
    .post("/api/auth" + path)
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send(data);
const get = (url, token) =>
  request(app)
    .get("/api/" + url)
    .auth(token, { type: "bearer" });
let db;
beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  const passwordHash = await bcrypt.hash(password, 10);
  await User.insertMany(
    roles.map((role) => ({
      role,
      name: role,
      email: role + "@campus.test",
      passwordHash,
      mustChangePassword: role === "faculty",
    })),
  );
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
test("API uses exact CORS, no-store and rejects duplicate parameters and reserved keys", async () => {
  const allowed = await request(app).get("/api/auth/me").set("Origin", origin).expect(401);
  expect(allowed.headers["access-control-allow-origin"]).toBe(origin);
  expect(allowed.headers["cache-control"]).toBe("no-store");
  expect(allowed.headers["x-powered-by"]).toBeUndefined();
  const denied = await request(app)
    .get("/api/auth/me")
    .set("Origin", "https://other.example")
    .expect(401);
  expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  for (const path of ["courses?page=1&page=2", "fees?constructor=x", "users?role%5B%5D=student"]) {
    await request(app)
      .get("/api/" + path)
      .expect(400);
  }
  for (const field of ["__proto__", "prototype", "constructor", "x.y", "$key"]) {
    const response = await request(app)
      .post("/api/fees")
      .set("Origin", origin)
      .send({ lines: [{ [field]: "invalid" }] })
      .expect(400);
    expect(response.body.error.message).toBe("Invalid request field.");
  }
  await request(app)
    .post("/api/fees")
    .set("Origin", origin)
    .send({ value: "x".repeat(13000) })
    .expect(413);
});
test("role map, scoped rows and middleware fail closed", () => {
  for (const role of roles) expect(can(role, "settings", "read")).toBe(role === "super_admin");
  expect(rowScope({ role: "student", _id: "me" }, "marks")).toEqual({ student: "me" });
  expect(rowScope({ role: "faculty", _id: "me" }, "courses")).toEqual({ faculty: "me" });
  expect(() => rowScope({ role: "hod" }, "faculty")).toThrow();
  expect(() => authorize("admin")({ user: { role: "student" } })).toThrow();
  expect(() => checkPermission("fees", "update")({ user: { role: "student" } })).toThrow();
});
test("invalid credentials, invalid origin and structured input", async () => {
  await request(app).post("/api/auth/login").send({}).expect(403);
  await post("/login", { email: { $gt: "" }, password }).expect(400);
  await post("/login", { email: "admin@campus.test", password: "wrong" }).expect(401);
  await request(app).get("/api/dashboard").expect(401);
});
test("a repeated bearer expires at its exact deadline within a verification window", async () => {
  const { body } = await login("faculty").expect(200);
  const token = body.data.accessToken;
  const deadline = jwt.decode(token).exp * 1000;
  const clock = jest.spyOn(Date, "now").mockReturnValue(deadline - 1000);
  try {
    await get("auth/me", token).expect(200);
    await get("auth/me", token).expect(200);
    clock.mockReturnValue(deadline);
    await get("auth/me", token).expect(401);
  } finally {
    clock.mockRestore();
  }
});

test("revoking other sessions invalidates access and refresh only for this account", async () => {
  const first = await login("hod").expect(200);
  const second = await login("hod").expect(200);
  const other = await login("accountant").expect(200);
  const current = second.body.data.accessToken;
  await get("auth/me", first.body.data.accessToken).expect(200);
  const info = (await get("auth/sessions", current).expect(200)).body.data;
  expect(info.others).toBe(1);
  expect(Object.keys(info.current).sort()).toEqual(["createdAt", "expiresAt"]);
  const revoke = () =>
    post("/sessions/revoke-others").auth(current, { type: "bearer" }).expect(200);
  expect((await revoke()).body.data.revoked).toBe(1);
  await get("auth/me", first.body.data.accessToken).expect(401);
  await post("/refresh", {}, first.headers["set-cookie"][0].split(";")[0]).expect(401);
  await get("auth/me", other.body.data.accessToken).expect(200);
  expect((await revoke()).body.data.revoked).toBe(0);
});
test("rotating secure cookies, logout, settings and access token lifetime", async () => {
  const r = await login("student").expect(200);
  expect(r.body.data.user.passwordHash).toBeUndefined();
  expect(r.body.data.refreshToken).toBeUndefined();
  const raw = r.headers["set-cookie"][0];
  for (const part of ["HttpOnly", "SameSite=None", "Secure"]) expect(raw).toContain(part);
  const cookie = raw.split(";")[0],
    token = r.body.data.accessToken;
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
  expect(claims.exp - claims.iat).toBe(900);
  await get("settings", token).expect(403);
  const rotated = await post("/refresh", {}, cookie).expect(200);
  await post("/refresh", {}, cookie).expect(401);
  await post("/logout", {}, rotated.headers["set-cookie"][0].split(";")[0]).expect(200);
  await get("dashboard", token).expect(401);
  const root = await login("super_admin").expect(200);
  await get("settings", root.body.data.accessToken).expect(200);
});
test("temporary credentials require password change and revoke older sessions", async () => {
  const token = (await login("faculty")).body.data.accessToken;
  await get("dashboard", token).expect(403);
  const next = "a longer replacement";
  await post("/change-password", { currentPassword: password, password: next })
    .auth(token, { type: "bearer" })
    .expect(200);
  await get("auth/me", token).expect(401);
  const r = await post("/login", { email: "faculty@campus.test", password: next }).expect(200);
  await get("dashboard", r.body.data.accessToken).expect(200);
});
test("reset token is single-use and invalidates issued credentials", async () => {
  const email = "admin@campus.test",
    token = randomToken();
  const session = await login("admin");
  const response = await post("/forgot-password", { email }).expect(200);
  expect(response.body.data.token).toBeUndefined();
  await User.updateOne(
    { email },
    { resetHash: hash(token), resetExpires: new Date(Date.now() + 60000) },
  );
  const payload = { token, password: "a changed password" };
  await post("/reset-password", payload).expect(200);
  await post("/reset-password", payload).expect(400);
  await get("auth/me", session.body.data.accessToken).expect(401);
});
test("login attempts are throttled", async () => {
  let status;
  for (let i = 0; i < 11; i++) status = (await post("/login", {})).status;
  expect(status).toBe(429);
});

test("recovery sends a private link once and stores only its digest", async () => {
  const { requestRecovery } = await import("../services/recovery.js");
  const email = "recovery@example.edu";
  await User.create({
    email,
    name: "Recovery",
    role: "student",
    passwordHash: await bcrypt.hash(password, 10),
  });
  const settings = {
    CLIENT_ORIGIN: origin,
    RESEND_API_KEY: "mock",
    MAIL_FROM: "office@example.edu",
  };
  const messages = [];
  const send = async (_, options) => {
    messages.push(JSON.parse(options.body));
    return { ok: true };
  };
  await requestRecovery("unknown@example.edu", settings, send);
  await requestRecovery(email, settings, send);
  await requestRecovery(email, settings, send);
  expect(messages).toHaveLength(1);
  expect(messages[0].to).toEqual([email]);
  const token = messages[0].text.split(origin + "/reset-password#")[1].slice(0, 64);
  expect((await User.findOne({ email }).select("+resetHash")).resetHash).toBe(hash(token));
  await post("/reset-password", { token, password }).expect(200);
  await post("/reset-password", { token, password }).expect(400);
});

test("both portal origins support authenticated writes and unrelated hosts stay blocked", async () => {
  const primary = "https://sidex-os-erp.vercel.app";
  const dual = createApp({
    CLIENT_ORIGIN: primary,
    LEGACY_CLIENT_ORIGIN: origin,
    JWT_SECRET: randomToken(),
    production: true,
  });
  for (const allowed of [primary, origin]) {
    await request(dual)
      .post("/api/auth/logout")
      .set("Origin", allowed)
      .send({})
      .expect("Access-Control-Allow-Origin", allowed)
      .expect("Access-Control-Allow-Credentials", "true")
      .expect(200);
  }
  for (const denied of [primary + ".example.org", "https://preview.vercel.app", "null"]) {
    await request(dual).post("/api/auth/logout").set("Origin", denied).send({}).expect(403);
  }
});

test("probes, redacted request correlation and backup age", async () => {
  const live = await request(app).get("/live").set("X-Request-ID", "untrusted").expect(200);
  expect(live.body.data).toEqual({ live: true });
  expect(live.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  for (const path of ["/ready", "/health"]) {
    const result = await request(app).get(path).expect(200);
    expect(result.body.data).toEqual({ ready: true });
    expect(result.headers["cache-control"]).toBe("no-store");
  }
  const log = logRequest(
    { "response-time": () => "4.2" },
    { method: "POST", requestId: "opaque", url: "/secret", body: { password: "private" } },
    { statusCode: 401 },
  );
  expect(JSON.parse(log)).toEqual({
    method: "POST",
    requestId: "opaque",
    status: 401,
    durationMs: 4.2,
  });
  expect(backupState()).toBe("Unknown");
  expect(backupState("invalid")).toBe("Invalid timestamp");
  expect(backupState(new Date().toISOString())).toBe("Within 36 hours");
  expect(backupState("2000-01-01T00:00:00Z")).toBe("Older than 36 hours");
});
