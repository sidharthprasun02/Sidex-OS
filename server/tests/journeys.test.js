import { beforeAll, afterAll, test, expect } from "@jest/globals";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { createApp } from "../app.js";
import { User } from "../models/User.js";
import { Department } from "../models/Academic.js";
import { randomToken } from "../services/session.js";

const origin = "https://portal.example",
  password = randomToken();
const app = createApp({ CLIENT_ORIGIN: origin, JWT_SECRET: randomToken(), production: true });
const journeys = [
  ["super_admin", "settings", "documents"],
  ["admin", "campus?kind=Hostel&view=catalog&report=all", "settings"],
  ["hod", "lectures?date=2026-12-15", "fees/report"],
  ["faculty", "exams?filter=Duties", "fees/report"],
  ["student", "careers?view=openings", "careers?view=companies"],
  ["accountant", "fees/report", "lectures?date=2026-12-15"],
  ["parent", "family", "fees/report"],
];
let db;
beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  const department = await Department.create({ name: "Test department", code: "TST" });
  const passwordHash = await bcrypt.hash(password, 10);
  await User.insertMany(
    journeys.map(([role]) => ({
      name: role,
      email: role + "@example.test",
      department: department.id,
      role,
      passwordHash,
      mustChangePassword: false,
    })),
  );
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
test.each(journeys)(
  "%s can sign in, use its workspace, refresh and sign out",
  async (role, allowed, denied) => {
    const post = (action, body, cookie = "") =>
      request(app)
        .post("/api/auth/" + action)
        .set("Origin", origin)
        .set("Cookie", cookie)
        .send(body);
    const get = (path, token) =>
      request(app)
        .get("/api/" + path)
        .auth(token, { type: "bearer" });
    const login = await post("login", { email: role + "@example.test", password }).expect(200);
    const token = login.body.data.accessToken;
    expect(login.body.data.user.role).toBe(role);
    const summary = (await get("dashboard", token).expect(200)).body.data;
    expect(summary.role).toBe(role);
    const academic = ["super_admin", "admin", "hod"].includes(role);
    await get("dashboard/comparison?from=2026-01-01&to=2026-01-10", token).expect(
      academic ? 200 : 403,
    );
    if (academic)
      await get("dashboard/comparison?from=2026-05-20&to=2026-01-01", token).expect(400);
    expect(Boolean(summary.daily.health)).toBe(role === "super_admin");
    expect(Boolean(summary.daily.week)).toBe(["hod", "faculty"].includes(role));
    expect(Array.isArray(summary.cohorts)).toBe(["super_admin", "admin"].includes(role));
    expect("CGPA" in summary.metrics).toBe(role === "student");
    expect("Transfer requests" in summary.metrics).toBe(role === "accountant");
    expect("Awaiting enrollment" in summary.metrics).toBe(role === "super_admin");
    if (role === "super_admin") expect(summary.metrics["Awaiting enrollment"]).toBe(1);
    expect("Net today" in summary.metrics).toBe(
      ["super_admin", "admin", "accountant"].includes(role),
    );
    expect("Unexpired sessions" in summary.metrics).toBe(role === "super_admin");
    expect("Hostel beds used" in summary.metrics).toBe(["super_admin", "admin"].includes(role));
    expect("Admissions to review" in summary.metrics).toBe(["super_admin", "admin"].includes(role));
    if (role === "faculty") expect(summary.day.classes).toEqual([]);
    if (role === "parent") {
      expect(Object.keys(summary.metrics)).toEqual(["Notices"]);
      expect(summary.charts).toEqual([]);
      expect(summary.deadlines).toEqual([]);
    }
    await get(allowed, token).expect(200);
    await get(denied, token).expect(403);
    await get("inbox", token).expect(200);
    await get("auth/sessions", token).expect(200);
    const cookie = (response) => response.headers["set-cookie"][0].split(";")[0];
    const fresh = await post("refresh", {}, cookie(login)).expect(200);
    await get(allowed, fresh.body.data.accessToken).expect(200);
    await post("logout", {}, cookie(fresh)).expect(200);
    await get(allowed, token).expect(401);
    await get(allowed, fresh.body.data.accessToken).expect(401);
  },
);
