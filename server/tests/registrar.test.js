import { beforeAll, afterAll, test, expect } from "@jest/globals";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import request from "supertest";
import { User } from "../models/User.js";
import { initAcademic, StudentProfile } from "../models/Academic.js";
import { createApp } from "../app.js";
import { randomToken } from "../services/session.js";

const origin = "http://127.0.0.1:5174";
const app = createApp({ CLIENT_ORIGIN: origin, JWT_SECRET: randomToken(), production: false });
const password = randomToken().slice(0, 20);
const tokens = {};
let db;

function send(method, path, role, body) {
  const agent = request(app);
  const r = agent[method]("/api/" + path).set("Origin", origin);
  if (role) r.auth(tokens[role], { type: "bearer" });
  if (body) r.send(body);
  return r;
}
async function add(key, data, role = "admin") {
  const r = await send("post", key, role, data);
  if (r.status !== 201) throw Error(JSON.stringify(r.body));
  return r.body.data;
}
async function login(role, pass = password) {
  const r = await send("post", "auth/login", null, {
    email: role + "@campus.test",
    password: pass,
  }).expect(200);
  tokens[role] = r.body.data.accessToken;
}
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri());
  await initAcademic();
  for (const role of ["super_admin", "admin"]) {
    await User.create({
      name: role,
      email: role + "@campus.test",
      passwordHash: await bcrypt.hash(password, 10),
      mustChangePassword: false,
      role,
    });
    await login(role);
  }
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

test("only a reauthenticated super admin can issue a requested student link once", async () => {
  const email = "recover@campus.test";
  await User.create({
    name: "Recovery",
    role: "student",
    email,
    passwordHash: await bcrypt.hash(password, 10),
    resetRequestedAt: new Date(),
  });
  const issue = (role, currentPassword = password) =>
    send("post", "users/student/recovery", role, { email, currentPassword });
  await issue("admin").expect(403);
  await issue("super_admin", "wrong").expect(403);
  const result = await issue("super_admin").expect(200);
  expect(result.body.data.token).toMatch(/^[a-f0-9]{64}$/);
  await issue("super_admin").expect(404);
  await User.deleteOne({ email });
});

test("office can enroll students and assign courses with department and role boundaries", async () => {
  const a = await add("departments", { name: "Computer Science", code: "CSE" });
  const b = await add("departments", { name: "Mathematics", code: "MAT" });
  const { id: program } = await add("programs", {
    name: "B.Tech",
    code: "BTECH",
    semesters: 8,
    department: a.id,
  });
  const person = (role, department = a.id) => ({
    name: "Test " + role,
    email: role + "@campus.test",
    role,
    department,
  });
  await send("post", "users", "admin", person("hod")).expect(403);
  const create = async (role, by) => {
    const account = await add("users", person(role), by);
    await login(role, account.temporaryPassword);
    await send("get", "courses", role).expect(403);
    await send("post", "auth/change-password", role, {
      password,
      currentPassword: account.temporaryPassword,
    }).expect(200);
    await login(role);
    return account.id;
  };
  await create("hod", "super_admin");
  await send("post", "users", "hod", person("faculty", b.id)).expect(403);
  const faculty = await create("faculty", "hod");
  const student = await create("student", "admin");
  expect(await StudentProfile.exists({ user: student })).toBeTruthy();
  const cohort = { program, semester: 1, section: "A", batch: 2026 };
  const data = { ...cohort, code: "CS101", name: "Intro to programming", credits: 4, faculty };
  const course = await add("courses", data, "hod");
  await add("courses", { ...data, section: "B" });
  await add("courses", { ...data, batch: 2025 });
  await send("post", "courses", "admin", { ...data, semester: 9 }).expect(400);
  await send("post", "courses", "faculty", data).expect(403);
  await send("post", "courses", "admin", { ...data, faculty: student }).expect(400);
  const enrollment = { ...cohort, batch: 2026, rollNumber: "A101", student };
  const e = await add("enrollments", enrollment);
  await send("post", "enrollments", "admin", enrollment).expect(409);
  const list = async (key, role) => (await send("get", key, role).expect(200)).body.data;
  await send("patch", "users/" + student, "admin", {
    ...person("student"),
    guardian: "Test Guardian",
    phone: "9876543210",
  }).expect(200);
  expect((await list("profile", "student")).profile.guardian).toBe("Test Guardian");
  await send("patch", "users/" + student, "admin", person("faculty")).expect(403);
  await send("patch", "users/" + student, "admin", person("student", b.id)).expect(409);
  await send("patch", "courses/" + course.id, "hod", { ...data, credits: 3 }).expect(200);
  expect((await list("courses?batch=2025", "faculty")).total).toBe(1);
  expect((await list("courses?batch=2025", "student")).total).toBe(0);
  expect((await list("users?role=student&active=true", "admin")).items.map((u) => u._id)).toEqual([
    student,
  ]);
  expect((await list("courses", "student")).items.map((c) => c._id)).toEqual([course.id]);
  expect((await list("courses", "faculty")).total).toBe(3);
  expect((await list("departments", "hod")).total).toBe(1);
  expect((await list("users", "hod")).items.map((u) => u.role)).toEqual(["faculty"]);
  expect((await list("profile", "student")).enrollment.rollNumber).toBe("A101");
  const page = await list("users?size=1&page=2&sort=email&order=desc&q=test", "admin");
  expect(page.total).toBe(2);
  expect(page.items).toHaveLength(1);
  expect(JSON.stringify(page)).not.toContain("passwordHash");
  await send("get", "users?role[$ne]=student", "admin").expect(400);
  await send("get", "users", "student").expect(403);
  await send("delete", "users/" + faculty, "admin", {}).expect(409);
  await send("delete", "programs/" + program, "admin", {}).expect(409);
  await send("patch", "enrollments/" + e.id, "admin", { ...enrollment, section: "C" }).expect(200);
  expect((await list("courses", "student")).total).toBe(0);
  await send("delete", "enrollments/" + e.id, "admin", {}).expect(200);
  await send("delete", "users/" + student, "admin", {}).expect(200);
  await send("get", "profile", "student").expect(401);
  await send("post", "users/" + student + "/restore", "admin", {}).expect(200);
  await send("get", "profile", "student").expect(401);
});
