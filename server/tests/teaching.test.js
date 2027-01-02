import { beforeAll, afterAll, test, expect } from "@jest/globals";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHmac } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { User } from "../models/User.js";
import { upcomingSlot } from "../services/teaching.js";
import { reviewNumbers } from "../services/erpMigration.js";
import { SectionMove } from "../models/SectionMove.js";
import { applyDue } from "../services/transfers.js";
import { publishDue } from "../services/planner.js";
import { Lecture } from "../models/Lecture.js";
import { Intake, Duty } from "../models/Duty.js";
import { Release } from "../models/Support.js";
import { seatFilter } from "../services/electiveSeats.js";
import { Registration, Elective, Admission } from "../models/Registry.js";
import { Audit, Invoice, FeePlan } from "../models/Operations.js";
import { expired } from "../services/registerClock.js";
import {
  Attendance,
  RegisterClock,
  RegisterChange,
  Slot,
  Exam,
  Supplement,
  Mark,
} from "../models/Teaching.js";
import { Allocation } from "../models/Campus.js";
import { Course, Enrollment, Department, Program, initAcademic } from "../models/Academic.js";
import { issue, randomToken } from "../services/session.js";
import { grade, average, attendanceSummary } from "../config/grading.js";
import { dispatch, dispatchReminders } from "../services/notifications.js";
import { today } from "../services/operations.js";
import { forecast } from "../services/analytics.js";
import { fitScores } from "../services/analytics.js";
import { Assignment, Submission, Subscription, Notice } from "../models/Operations.js";
const config = {
  CLIENT_ORIGIN: "http://127.0.0.1:5174",
  JWT_SECRET: randomToken(),
  production: false,
};
const app = createApp(config);
const tokens = {},
  users = {};
let db, c1, c2, c3, c4, c5;
function call(role, method, path, body) {
  const agent = request(app);
  const r = agent[method]("/api/" + path)
    .auth(tokens[role], { type: "bearer" })
    .set("Origin", config.CLIENT_ORIGIN);
  return body ? r.send(body) : r;
}
const get = async (role, path) => (await call(role, "get", path).expect(200)).body.data;
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri("sidex_payment_sandbox"));
  await initAcademic();
  const dep = await Department.create({ code: "CS", name: "Computing" });
  const program = await Program.create({
    name: "B.Tech",
    code: "BT",
    semesters: 8,
    department: dep.id,
  });
  for (const key of [
    "hod",
    "faculty",
    "faculty2",
    "student",
    "student2",
    "admin",
    "super_admin",
    "accountant",
    "parent",
    "parent2",
  ]) {
    const role = key.replace("2", "");
    const user = await User.create({
      role,
      name: key,
      email: key + "@college.test",
      department: dep.id,
      passwordHash: "unusable",
      mustChangePassword: false,
    });
    users[key] = user.id;
    tokens[key] = (await issue({ cookie: () => {} }, user, config)).accessToken;
  }
  const cohort = {
    department: dep.id,
    program: program.id,
    batch: 2026,
    semester: 1,
    section: "A",
  };
  for (const name of ["student", "student2"])
    await Enrollment.create({ ...cohort, student: users[name], rollNumber: name.toUpperCase() });
  const course = async (code, extra = {}) =>
    (
      await Course.create({
        ...cohort,
        name: code,
        code,
        credits: 4,
        faculty: users.faculty,
        ...extra,
      })
    ).id;
  c1 = await course("CS101");
  c2 = await course("CS102", { credits: 2, faculty: users.faculty2 });
  c3 = await course("CS103", { section: "B" });
  c4 = await course("CS104", { section: "C", faculty: users.faculty2 });
  c5 = await course("CS201", { semester: 2, credits: 3 });
});
test("first-page invoice batches preserve owner, sort, totals and page boundaries", async () => {
  const createdAt = new Date("2025-01-01");
  const invoices = await Invoice.insertMany(
    ["student", "student2"].flatMap((name, index) =>
      Array.from({ length: 23 + index }, (_, i) => ({
        student: users[name],
        title: name + " fee " + i,
        amount: 100 + i,
        due: "2099-01-01",
        createdAt,
      })),
    ),
  );
  try {
    await Promise.all(
      ["student", "student2"].flatMap((name, index) =>
        ["asc", "desc"].map(async (order) => {
          const [first, second, small] = await Promise.all([
            get(name, "fees?size=20&order=" + order),
            get(name, "fees?page=2&size=20&order=" + order),
            get(name, "fees?size=1&order=" + order),
          ]);
          const ids = invoices
            .filter((r) => String(r.student) === users[name])
            .map((r) => r.id)
            .sort();
          if (order === "desc") ids.reverse();
          expect(first.total).toBe(23 + index);
          expect(small.total).toBe(first.total);
          expect(small.items.map((r) => r._id)).toEqual(ids.slice(0, 1));
          expect(first.items.length).toBe(20);
          expect([...first.items, ...second.items].map((r) => r._id)).toEqual(ids);
          expect(first.items.every((r) => r.student._id === users[name])).toBe(true);
        }),
      ),
    );
  } finally {
    await Invoice.deleteMany({ _id: { $in: invoices.map((i) => i._id) } });
  }
});
test("classmates share audience counts but retain distinct author exceptions", async () => {
  const rows = await Notice.insertMany(
    [
      { course: c1, author: users.student },
      { course: c3, author: users.student },
      { course: c3, author: users.student2, expires: "2001-01-01" },
      { role: "faculty", author: users.admin },
      { batch: 2026, author: users.admin },
    ].map((fields, i) => ({ ...fields, title: "Audience " + i, body: "Test" })),
  );
  try {
    const roles = Array.from({ length: 12 }, (_, i) => (i % 2 ? "student" : "student2"));
    const dashboards = await Promise.all(roles.map((role) => get(role, "dashboard")));
    expect(dashboards.map((d) => d.metrics.Notices)).toEqual(
      roles.map((role) => (role === "student" ? 3 : 2)),
    );
  } finally {
    await Notice.deleteMany({ _id: { $in: rows.map((r) => r._id) } });
  }
});

test("concurrent student dashboards enforce course audiences, expiry, withheld results and fee ownership", async () => {
  const student = users.student2;
  await Enrollment.updateOne({ student }, { $set: { section: "B" } });
  const notices = await Notice.insertMany(
    [
      { course: c1 },
      { course: c2 },
      { course: c3 },
      { course: c3, expires: "2001-01-01" },
      { role: "faculty" },
    ].map((fields, i) => ({ ...fields, title: "Private " + i, body: "Test", author: users.admin })),
  );
  const marks = await Mark.insertMany(
    [
      { student, course: c3, withheld: true },
      { student: users.student, course: c2 },
    ].map((data) => ({ ...data, internal: 20, external: 42, updatedBy: users.faculty })),
  );
  const upcoming = await Exam.create({
    course: c3,
    title: "Private sitting",
    date: "2099-03-04",
    start: "09:00",
    end: "10:00",
    room: "Test",
    capacity: 1,
    updatedBy: users.faculty,
    candidates: [{ student, rollNumber: "STUDENT2", seat: 1 }],
  });
  const invoices = await Invoice.insertMany(
    [student, users.student].map((student, i) => ({
      student,
      amount: 5000,
      title: "Private bill " + i,
      due: "2099-01-01",
    })),
  );
  try {
    expect((await get("faculty", "dashboard")).daily.partialMarks).toBe(1);
    await Promise.all(
      ["student", "student2", "student", "student2"].map(async (role, i) => {
        const [dash, fees, grades] = await Promise.all(
          ["dashboard", "fees", "marks/mine"].map((url) => get(role, url)),
        );
        expect(dash.metrics["Upcoming exams"]).toBe(i % 2);
        expect(dash.daily.exams.map((e) => e.title)).toEqual(i % 2 ? ["Private sitting"] : []);
        expect(dash.daily.exams[0]?.candidates).toBeUndefined();
        expect(dash.metrics.Notices).toBe(i % 2 ? 1 : 2);
        expect(dash.day.enrollment.rollNumber).toBe(role.toUpperCase());
        expect(Object.keys(dash.day.enrollment).sort()).toEqual([
          "_id",
          "batch",
          "program",
          "rollNumber",
          "section",
          "semester",
        ]);
        expect(dash.day.enrollment.section).toBe(i % 2 ? "B" : "A");
        expect(dash.results.map((r) => r.total)).toEqual(i % 2 ? [] : [62]);
        expect(fees.items.map((r) => r.title)).toEqual(["Private bill " + (i % 2 ? 0 : 1)]);
        expect(grades.items.map((r) => r._id).sort()).toEqual(i % 2 ? [c3] : [c1, c2].sort());
        expect(grades.items.filter((r) => r.total !== null).map((r) => r.total)).toEqual(
          i % 2 ? [] : [62],
        );
      }),
    );
  } finally {
    await Enrollment.updateOne({ student }, { $set: { section: "A" } });
    for (const [Model, rows] of [
      [Exam, [upcoming]],
      [Notice, notices],
      [Mark, marks],
      [Invoice, invoices],
    ])
      await Model.deleteMany({ _id: { $in: rows.map((r) => r._id) } });
  }
});
test("a first register after a transfer reconstructs the section on the class date", async () => {
  const student = users.student2;
  const key = { course: c1, date: "2025-01-28", period: 14 };
  await Enrollment.updateOne(
    { student },
    {
      $set: {
        section: "B",
        sectionSince: "2025-02-01",
        sectionHistory: [
          {
            from: "A",
            to: "B",
            semester: 1,
            start: "2025-01-01",
            end: "2025-02-01",
            actor: users.admin,
          },
        ],
      },
    },
  );
  try {
    await call("faculty", "post", "attendance", {
      ...key,
      rows: [{ student, status: "Present", version: null }],
    }).expect(200);
    const clock = await RegisterClock.findOne(key);
    expect(clock.roster.map(String).sort()).toEqual([users.student, student].sort());
    await call("faculty", "post", "attendance", {
      ...key,
      date: "2025-02-03",
      rows: [{ student, status: "Present", version: null }],
    }).expect(400);
  } finally {
    await Enrollment.updateOne(
      { student },
      { $set: { section: "A" }, $unset: { sectionSince: 1, sectionHistory: 1 } },
    );
    const clock = await RegisterClock.findOneAndDelete(key);
    if (clock) await RegisterChange.deleteMany({ register: clock._id });
    await Attendance.deleteMany(key);
    await Audit.deleteMany({ resource: "attendance", target: c1, actor: users.faculty });
  }
});

test.each([12, 13])(
  "concurrent first saves with second period %i keep instructors, snapshots, versions and audit entries independent",
  async (secondPeriod) => {
    const date = "2025-02-04",
      period = 13;
    const save = (role, course, status) =>
      call(role, "post", "attendance", {
        date,
        period: course === c2 ? secondPeriod : period,
        course,
        rows: [{ student: users.student, status, version: null }],
      });
    const entries = [
      ["faculty", c1, "Present"],
      ["faculty2", c2, "Absent"],
    ];
    await Promise.all(entries.map((args) => save(...args).expect(200)));
    await save("faculty2", c1, "Present").expect(404);
    await save("faculty", c1, "Present").expect(409);
    for (const [role, course, status] of entries) {
      const key = { date, period: course === c2 ? secondPeriod : period, course };
      expect((await Attendance.findOne(key)).status).toBe(status);
      const clock = await RegisterClock.findOne(key);
      expect(String(clock.teacher)).toBe(users[role]);
      expect(clock.roster.map(String).sort()).toEqual([users.student, users.student2].sort());
      expect(+clock.lockedAt - clock.firstMarkedAt).toBe(86400000);
      const register = clock._id;
      const change = await RegisterChange.findOne({ register });
      expect(String(change.editor)).toBe(users[role]);
      expect(change.changes[0].after).toBe(status);
      const audit = {
        actor: users[role],
        target: course,
        resource: "attendance",
        action: "save",
        count: 1,
      };
      expect(await Audit.countDocuments(audit)).toBe(1);
      await Audit.deleteOne(audit);
      await RegisterChange.deleteOne({ register });
      await RegisterClock.deleteOne(key);
      await Attendance.deleteMany(key);
    }
  },
);
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
test("grade boundaries and attendance threshold", () => {
  expect(grade({ internal: 30, external: null }).points).toBeNull();
  expect(grade({ internal: 10, external: 30 }).points).toBe(4);
  expect(grade({ internal: 9, external: 30 }).points).toBe(0);
  expect(
    average([
      { credits: 2, points: 10 },
      { credits: 4, points: 0 },
      { credits: 3, points: null },
    ]),
  ).toEqual({ credits: 6, gpa: 3.33, pending: 1 });
  expect(attendanceSummary({ Present: 3, Absent: 1, Excused: 4 }).low).toBe(false);
  expect(attendanceSummary({ Excused: 1 }).percent).toBeNull();
});
test("dated substitute can only mark the linked attendance and shares the 24-hour lock", async () => {
  const key = { course: c1, date: "2025-05-05", period: 14 };
  const subject = await Course.findById(c1);
  const lecture = await Lecture.create({
    ...key,
    slot: new mongoose.Types.ObjectId(),
    department: subject.department,
    teacher: users.faculty,
    instructor: users.faculty2,
    updatedBy: users.hod,
    start: "09:00",
    end: "10:00",
    day: 1,
  });
  const path = "attendance?course=" + c1 + "&date=" + key.date + "&period=";
  await call("faculty2", "get", path + 13).expect(404);
  await call("faculty", "get", path + 14).expect(403);
  await call("faculty2", "get", path + 14).expect(200);
  const save = (role) =>
    call(role, "post", "attendance", {
      ...key,
      rows: [{ student: users.student, version: null, status: "Present" }],
    });
  await save("faculty").expect(403);
  await save("faculty2").expect(200);
  await call("faculty2", "post", "attendance/fill", { ...key, status: "Absent" }).expect(200);
  const clock = await RegisterClock.findOne(key);
  expect(String(clock.teacher)).toBe(users.faculty2);
  await RegisterClock.collection.updateOne({ _id: clock._id }, { $set: { lockedAt: new Date(0) } });
  await call("faculty2", "post", "attendance", {
    ...key,
    rows: [{ student: users.student, version: 0, status: "Absent" }],
  }).expect(409);
  await mongoose.model("Attendance").deleteMany(key);
  await RegisterChange.deleteMany({ register: clock._id });
  await clock.deleteOne();
  await lecture.deleteOne();
});
test("attendance isolates students, rejects stale writes and handles corrections", async () => {
  const base = { course: c1, date: "2026-01-01", period: 1 };
  const rows = [
    { student: users.student, status: "Absent", version: null },
    { student: users.student2, status: "Present", version: null },
  ];
  const save = (role, data) => call(role, "post", "attendance", { ...base, rows, ...data });
  await save("faculty2", {}).expect(404);
  await save("student", {}).expect(403);
  await save("faculty", { date: "2099-01-01" }).expect(400);
  await save("faculty", { rows: [rows[0], rows[0]] }).expect(400);
  await save("faculty", {}).expect(200);
  await save("faculty", {}).expect(409);
  expect((await get("faculty", "dashboard")).daily.partialMarks).toBeGreaterThanOrEqual(2);
  const comparison = await get(
    "hod",
    "dashboard/comparison?from=2026-01-02&to=2026-01-02&program=BT",
  );
  expect(comparison.items).toEqual([
    expect.objectContaining({ priorHeld: 2, priorPresent: 1, held: 0 }),
  ]);
  expect((await get("hod", "dashboard/comparison?department=OTHER")).items).toEqual([]);
  const report = await get("student", "attendance/mine?filter=Low");
  expect(report.total).toBe(1);
  expect(report.calendar.days).toEqual([{ date: base.date, present: 0, absent: 1, excused: 0 }]);
  expect((await get("student2", "attendance/mine?filter=Low")).calendar.days).toEqual([]);
  expect((await get("student2", "attendance/mine?filter=Low")).total).toBe(0);
  const path = "attendance?course=" + c1 + "&date=" + base.date + "&period=1";
  const roster = await get("faculty", path + "&size=1&sort=name");
  expect(roster.items[0].version).toBe(0);
  expect(roster.total).toBe(2);
  await save("faculty", { rows: [{ ...rows[0], version: 0, status: "Excused" }] }).expect(200);
  const history = await get("student", "attendance/history?course=" + c1);
  expect(history.items[0]).toMatchObject({ present: 0, absent: 0, excused: 1 });
  expect((await get("student", "attendance/mine")).calendar.overall).toMatchObject({
    held: 0,
    excused: 1,
    percent: null,
  });
  await call("student", "get", path).expect(403);
  await call("accountant", "get", path).expect(403);
  await call("admin", "delete", "courses/" + c1, {}).expect(409);
});
test("marks are validated, private, weighted and retained across terms", async () => {
  const row = { student: users.student, version: null, internal: 25, external: 65 };
  const write = (role, course, data) => call(role, "post", "marks", { course, rows: [data] });
  await write("hod", c1, row).expect(403);
  await write("faculty", c1, { ...row, internal: 31 }).expect(400);
  await write("faculty", c1, { ...row, student: users.admin }).expect(400);
  await write("faculty", c1, row).expect(200);
  await write("faculty2", c2, { ...row, internal: 20, external: 32 }).expect(200);
  // (4 × 10 + 2 × 6) / 6
  expect((await get("student", "marks/mine")).totals[0].gpa).toBe(8.67);
  expect((await get("student2", "marks/mine")).totals[0].gpa).toBeNull();
  await Enrollment.updateOne({ student: users.student }, { semester: 2 });
  await write("faculty", c5, { ...row, internal: 12, external: 30 }).expect(200);
  const cumulative = (await get("student", "marks/mine")).totals[0];
  expect(cumulative.gpa).toBe(7.11);
  expect(cumulative.terms[1].gpa).toBe(4);
  expect((await get("student", "marks/mine")).totals[0].terms[0].gpa).toBe(8.67);
  await Enrollment.updateOne({ student: users.student }, { semester: 1 });
});
test("weekly timetable rejects room, cohort and faculty overlaps but allows adjacent slots", async () => {
  const data = { course: c1, day: 1, start: "09:00", end: "10:00", room: "Lab 1" };
  const add = (extra, role = "hod") => call(role, "post", "timetable", { ...data, ...extra });
  await add({}, "faculty").expect(403);
  const first = (await add({}).expect(201)).body.data;
  await add({ course: c4, room: "lab   1" }).expect(409);
  await add({ course: c3, start: "09:30", room: "Lab 2" }).expect(409);
  await add({ course: c2, room: "Lab 2" }).expect(409);
  await add({ course: c4, start: "10:00", end: "11:00" }).expect(201);
  expect((await get("student", "timetable")).total).toBe(1);
  expect((await get("student", "timetable?program=BT&section=A")).items[0].nextDate).toMatch(
    /^\d{4}-/,
  );
  expect((await get("student", "timetable?program=OTHER")).total).toBe(0);
  expect(upcomingSlot(1, "09:00", Date.parse("2026-01-05T03:31:00Z"))).toBe("2026-01-12");
  expect((await get("faculty", "timetable")).total).toBe(1);
  await call("hod", "patch", "timetable/" + first.id, { ...data, day: 2, version: 0 }).expect(200);
  await call("hod", "delete", "timetable/" + first.id, { version: 0 }).expect(409);
  await call("hod", "delete", "timetable/" + first.id, { version: 1 }).expect(200);
  const oldDate = new Date("2022-03-01T10:00:00Z");
  await Release.collection.updateOne(
    { "entries.slot": new mongoose.Types.ObjectId(first.id), kind: "Added" },
    { $set: { createdAt: oldDate } },
  );
  const past = "timetable?asOf=2022-03-02";
  const before = await get("faculty", past);
  expect(before.total).toBe(1);
  expect(before.items[0]).toMatchObject({ day: 1, room: "LAB 1" });
  expect(before.items[0].nextDate).toBeUndefined();
  expect((await get("faculty2", past)).total).toBe(0);
  expect((await get("student", past)).total).toBe(0);
  expect((await get("faculty", "timetable?asOf=2022-02-28")).total).toBe(0);
  await call("faculty", "get", "timetable?asOf=2999-01-01").expect(400);
});
test("ranked club allocation serializes scarce seats and scopes evidence", async () => {
  const path = "institution/clubs";
  const year = Number(today().slice(0, 4));
  const create = (code) =>
    call("admin", "post", path + "/create", {
      year,
      code,
      name: code + " club",
      capacity: 1,
      until: year + "-12-31",
      faculty: "faculty@college.test",
    });
  await create("ART").expect(200);
  await create("TECH").expect(200);
  const join = (role, choices) => call(role, "post", path + "/join", { year, choices });
  await join("student", ["ART", "ART"]).expect(400);
  const pair = await Promise.all(
    ["student", "student2"].map((role) => join(role, ["ART", "TECH"])),
  );
  expect(pair.map((r) => r.status)).toEqual([200, 200]);
  const list = (role, view) => get(role, path + "?year=" + year + "&view=" + view);
  expect((await list("student", "Directory")).items.map((c) => c.remaining)).toEqual([0, 0]);
  expect((await list("student", "Members")).items[0].choices.map((c) => c.code)).toEqual([
    "ART",
    "TECH",
  ]);
  await join("student", ["TECH"]).expect(409);
  const membership = pair[0].body.data.id;
  const submit = (url) =>
    call("student", "post", path + "/submit", { membership, title: "District winner", url });
  await submit("javascript:bad").expect(400);
  const achievement = (await submit("https://example.org/evidence").expect(200)).body.data.id;
  expect((await list("student2", "Achievements")).total).toBe(0);
  expect((await list("faculty2", "Achievements")).total).toBe(0);
  const check = (role) =>
    call(role, "post", path + "/review", {
      achievement,
      decision: "Evidence confirmed",
      status: "Verified",
    });
  await check("faculty2").expect(404);
  await check("faculty").expect(200);
  expect((await list("student", "Achievements")).items[0].status).toBe("Verified");
  await call("student", "post", path + "/withdraw", { membership }).expect(200);
  expect((await list("student", "Directory")).items.reduce((n, c) => n + c.remaining, 0)).toBe(1);
});
test("course question bank requires approval, never sends restricted items or solution history to students", async () => {
  const item = {
    kind: "Practice",
    type: "Short",
    prompt: "What is a stack?",
    solution: "Private key",
    marks: 4,
    year: 2026,
    regulation: "R1",
    topic: "Stacks",
    unit: "1",
    outcome: "CO1",
    difficulty: "Easy",
  };
  const path = "questions?course=" + c1 + "&page=1&size=10&q=&sort=createdAt&order=desc";
  const send = (r, items) => call(r, "post", "questions", { course: c1, items });
  await send("student", [item]).expect(403);
  await send("faculty2", [item]).expect(404);
  await send("faculty", [item, item]).expect(409);
  await send("faculty", [
    item,
    { ...item, kind: "Restricted", prompt: "Confidential exam" },
  ]).expect(201);
  expect((await get("student", path)).total).toBe(0);
  const staff = await get("hod", path);
  expect(staff.items[0].solution).toBe(item.solution);
  for (const row of staff.items) {
    const review = (r) =>
      call(r, "post", "questions/" + row._id + "/review", {
        version: 0,
        note: "Verified",
        approve: true,
      });
    await review("faculty").expect(403);
    await review("hod").expect(200);
    await review("hod").expect(409);
  }
  const paper = (role, marks) =>
    call(role, "post", "questions/paper", {
      course: c1,
      kind: "Restricted",
      regulation: "R1",
      marks,
    });
  await paper("student", 4).expect(403);
  await paper("hod", 8).expect(409);
  const draft = (await paper("hod", 4).expect(200)).body.data;
  expect(draft.items.map((i) => i.prompt)).toEqual(["Confidential exam"]);
  expect(JSON.stringify(draft)).not.toContain(item.solution);
  const visible = await get("student", path);
  expect(visible.total).toBe(1);
  expect(JSON.stringify(visible)).not.toMatch(/Private key|Confidential exam|history|solution/);
  await call("faculty", "post", "questions/" + visible.items[0]._id + "/revise", {
    version: 1,
    item: { ...item, prompt: "Explain stacks" },
  }).expect(200);
  expect((await get("student", path)).total).toBe(0);
});
test("course lessons protect solutions, grade once and keep student progress private", async () => {
  const data = {
    course: c1,
    title: "Practice",
    notes: "Read chapter one",
    outcome: "CO1",
    programOutcome: "PO1",
    specificOutcome: "PSO2",
    goal: 75,
    questions: [
      { prompt: "Two plus two?", options: ["3", "4", "5"], correct: 1, feedback: "Add two pairs." },
    ],
  };
  await call("faculty2", "post", "lessons", data).expect(404);
  await call("student", "post", "lessons", data).expect(403);
  await call("faculty", "post", "lessons", { ...data, attachment: "javascript:alert(1)" }).expect(
    400,
  );
  const lesson = (await call("faculty", "post", "lessons", data).expect(201)).body.data.id;
  const path = "lessons?course=" + c1 + "&page=1&size=5&q=&sort=createdAt&order=desc";
  const before = await get("student", path);
  expect(before.items[0].questions[0]).toEqual({
    prompt: "Two plus two?",
    options: ["3", "4", "5"],
  });
  const rollup = "lessons?view=outcomes&page=1&size=10&q=PSO2&sort=program&order=asc";
  await call("student", "get", rollup).expect(403);
  expect((await get("faculty2", rollup)).total).toBe(0);
  expect((await get("faculty", rollup + "&filter=No%20submissions")).items[0].mean).toBeNull();
  const send = (answers) => call("student", "post", "lessons/complete", { lesson, answers });
  await send([]).expect(400);
  expect((await send([1]).expect(201)).body.data.score).toBe(1);
  await send([0]).expect(409);
  expect((await get("student", path)).done).toBe(1);
  expect((await get("student2", path)).done).toBe(0);
  expect((await get("faculty", path)).items[0].mean).toBe(1);
  const summary = (await get("hod", rollup)).items[0];
  expect(summary).toMatchObject({
    program: "BT",
    po: "PO1",
    pso: "PSO2",
    attempts: 1,
    quizzes: 1,
    met: 1,
    mean: 100,
  });
  expect(summary.student).toBeUndefined();
  expect(summary.answers).toBeUndefined();
  expect((await get("faculty", path)).items[0].receipt).toBeUndefined();
  expect((await get("student", path)).items[0].receipt).toMatch(/^[a-f0-9]{24}$/);
  const review = (role, stage, version) =>
    call(role, "post", "lessons/" + lesson + "/action", {
      stage,
      version,
      note: "Review teaching examples",
    });
  await review("student", "Proposed", 0).expect(403);
  await review("faculty2", "Proposed", 0).expect(404);
  await review("faculty", "Proposed", 0).expect(200);
  await review("faculty", "Accepted", 1).expect(403);
  await review("hod", "Accepted", 1).expect(200);
  expect((await get("student", path)).items[0].actions).toBeUndefined();
  expect((await get("hod", path)).items[0].actions).toHaveLength(2);
  const paper = {
    ...data,
    goal: undefined,
    programOutcome: undefined,
    specificOutcome: undefined,
    resource: "Past paper",
    attachment: "https://college.test/paper",
    questions: [],
  };
  await call("faculty", "post", "lessons", paper).expect(400);
  await call("faculty", "post", "lessons", { ...paper, session: "Spring 2026" }).expect(201);
  expect((await get("student", path + "&filter=Past%20paper")).items[0].session).toBe(
    "Spring 2026",
  );
});
test("submission privacy, course ownership, bounded grades and optimistic review", async () => {
  const task = {
    course: c1,
    title: "Loops",
    body: "Explain a loop.",
    due: "2099-01-01",
    maximum: 10,
  };
  await call("faculty2", "post", "assignments", task).expect(404);
  const { id } = (await call("faculty", "post", "assignments", task).expect(201)).body.data;
  const path = "assignments/" + id + "/submit";
  const answer = { body: "Repeat until done." };
  const result = (await call("student", "post", path, answer).expect(201)).body.data;
  await call("student", "post", path, answer).expect(409);
  const view = "submissions?assignment=" + id;
  expect((await get("student2", view)).total).toBe(0);
  const review = (role, score) =>
    call(role, "patch", "submissions/" + result.id + "/review", {
      score,
      feedback: "Good",
      version: 0,
    });
  await review("faculty2", 8).expect(404);
  await review("faculty", 11).expect(400);
  await review("faculty", 0).expect(200);
  await review("faculty", 9).expect(409);
  expect((await get("student", view)).items[0].score).toBe(0);
  await call("faculty", "delete", "assignments/" + id, {}).expect(409);
});
test("assignment lifecycle protects history, files, scoring and deadline analytics", async () => {
  const task = {
    course: c1,
    title: "Field notes",
    body: "Write notes",
    due: "2099-02-01",
    opens: "2099-01-01",
    maximum: 5,
    allowLate: true,
    rubric: [{ label: "Accuracy", points: 5 }],
  };
  const create = (data) => call("faculty", "post", "assignments", { ...task, ...data });
  await create({ maximum: 7 }).expect(400);
  const { id } = (await create({}).expect(201)).body.data;
  const status = async (role = "student") =>
    (await get(role, "assignments?q=Field")).items.find((t) => t._id === id);
  const path = "assignments/" + id;
  const answer = { body: "Notes", file: { name: "notes.txt", text: "x".repeat(14000) } };
  const submit = (data) => call("student", "post", path + "/submit", data);
  expect((await status()).status).toBe("Upcoming");
  await submit(answer).expect(409);
  await Assignment.updateOne({ _id: id }, { $unset: { opens: 1 } });
  expect((await status()).status).toBe("Pending");
  expect((await get("faculty", "performance?course=" + c1 + "&filter=Missing%20work")).total).toBe(
    0,
  );
  const exempt = { email: "student2@college.test", reason: "Medical", restore: false };
  await call("faculty2", "post", path + "/exemption", exempt).expect(404);
  await call("faculty", "post", path + "/exemption", exempt).expect(201);
  expect((await status("student2")).status).toBe("Exempted");
  expect((await status()).exemptions).toBeUndefined();
  await call("student2", "post", path + "/submit", answer).expect(409);
  await Assignment.updateOne({ _id: id }, { due: "2020-01-01" });
  expect((await status()).status).toBe("Overdue");
  expect((await get("student", "insights?course=" + c1)).items[0].overdue).toBe(1);
  expect((await get("student2", "insights?course=" + c1)).items[0].overdue).toBe(0);
  await submit({ body: "test", file: { name: "attack.html", text: "bad" } }).expect(400);
  const work = "submissions/" + (await submit(answer).expect(201)).body.data.id;
  expect((await status()).status).toBe("Late submitted");
  expect((await get("student", "assignments?filter=Late%20submitted&q=Field")).total).toBe(1);
  expect((await get("student2", "assignments?filter=Exempted&q=Field")).total).toBe(1);
  expect((await get("student", "insights?course=" + c1)).items[0]).toMatchObject({
    progress: 100,
    late: 1,
    overdue: 0,
  });
  const review = (data) =>
    call("faculty", "patch", work + "/review", { feedback: "Check details", ...data });
  await review({ marks: [6], version: 0 }).expect(400);
  await review({ revision: true, version: 0 }).expect(200);
  expect((await status()).status).toBe("Resubmission required");
  await submit({ body: "Revised", version: 1 }).expect(201);
  await review({ marks: [4], version: 2 }).expect(200);
  expect((await status()).status).toBe("Evaluated");
  const ask = (role) =>
    call(role, "post", work + "/recheck", { version: 3, reason: "Check criterion" });
  await ask("student2").expect(404);
  await ask("student").expect(201);
  await ask("student").expect(409);
  await review({ marks: [5], version: 4 }).expect(200);
  await call("student2", "get", work + "/history").expect(404);
  await call("faculty2", "get", work + "/history").expect(404);
  const history = await get("student", work + "/history");
  expect(history[0].file.text).toHaveLength(14000);
  expect(history.at(-1).request).toBe("Check criterion");
  expect((await get("student", "submissions?assignment=" + id)).items[0].score).toBe(5);
  await Submission.deleteMany({ assignment: id });
  await Assignment.deleteOne({ _id: id });
});
test("fee plans preview enrolled students, issue exact instalments once and protect late fees", async () => {
  const base = "fees/plans";
  const post = (path, data, role = "accountant") => call(role, "post", path, data);
  const plan = {
    program: "BT",
    semester: 1,
    batch: 2026,
    title: "Semester billing",
    lines: [
      { label: "Tuition", amount: 10001 },
      { label: "Library fine", amount: 97 },
      { label: "Transport", amount: 3 },
    ],
    dates: ["2020-01-01", "2099-01-01"],
    lateFee: 201,
  };
  await post(base, plan, "student").expect(403);
  await post(base, { ...plan, semester: 10 }).expect(400);
  await post(base, { ...plan, dates: plan.dates.slice().reverse() }).expect(400);
  const { id } = (await post(base, plan).expect(201)).body.data;
  expect(
    (await get("admin", base + "?q=BT&semester=1&page=1&size=10&order=desc")).items[0]._id,
  ).toBe(id);
  await call("faculty", "get", base).expect(403);
  const scope = { plan: id, section: "A" };
  const preview = async () => (await post(base + "/preview", scope).expect(200)).body.data;
  const batch = await preview();
  expect(batch.parts.map((p) => p.amount)).toEqual([5051, 5050]);
  expect(batch.students).toHaveLength(2);
  const data = {
    ...scope,
    revision: batch.revision,
    students: batch.students.map(({ student }) => ({
      student,
      concession: 500,
      scholarship: 1000,
      note: "Merit award",
    })),
  };
  const issue = (payload) => post(base + "/issue", payload);
  await issue({
    ...data,
    students: [data.students[0], { ...data.students[1], concession: 99999 }],
  }).expect(400);
  expect((await preview()).students.every((r) => !r.issued)).toBe(true);
  await issue({ ...data, section: "B" }).expect(409);
  data.students[1].concession = 10101;
  data.students[1].scholarship = 0;
  expect((await issue(data).expect(201)).body.data.saved).toBe(4);
  const waived = await get("student2", "fees?q=Semester%20billing");
  expect(waived.items.map((r) => r.amount)).toEqual([0, 0]);
  await issue(data).expect(409);
  const mine = await get("student", "fees?q=Semester%20billing&sort=due&order=asc");
  expect(mine.total).toBe(2);
  const [first, last] = mine.items;
  expect(first).toMatchObject({ amount: 4551, aid: 1000, concession: 500, status: "Overdue" });
  expect(last.amount).toBe(5050);
  const late = (r) => "fees/" + r._id + "/late-fee";
  await post(late(first), {}, "student").expect(403);
  await post(late(last), {}).expect(409);
  await post(late(first), {}).expect(200);
  await post(late(first), {}).expect(409);
  await call("admin", "delete", "fees/" + first._id, {}).expect(409);
  const invoices = mongoose.model("Invoice");
  expect((await invoices.findById(first._id)).amount).toBe(4752);
  await invoices.deleteMany({ plan: id });
  await mongoose.model("FeePlan").deleteOne({ _id: id });
});
test("receipts, overpayment, duplicate protection and private fee balances", async () => {
  const invoice = {
    email: "student@college.test",
    title: "Lab fee",
    amount: 10000,
    due: "2020-01-01",
  };
  await call("admin", "post", "fees", {
    ...invoice,
    lines: [{ label: "Tuition", amount: 1 }],
  }).expect(400);
  invoice.lines = [{ label: "Lab", amount: 10000 }];
  const { id } = (await call("accountant", "post", "fees", invoice).expect(201)).body.data;
  const pay = (amount, reference) =>
    call("accountant", "post", "fees/" + id + "/payments", { amount, reference });
  await pay(4000, "ABC").expect(201);
  const other = (
    await call("admin", "post", "fees", { ...invoice, email: "student2@college.test" }).expect(201)
  ).body.data;
  await call("accountant", "post", "fees/" + other.id + "/payments", {
    amount: 100,
    reference: "abc",
  }).expect(409);
  await call("admin", "delete", "fees/" + other.id, {}).expect(200);
  await pay(4000, "ABC").expect(409);
  await pay(7000, "XYZ").expect(409);
  expect((await get("student", "fees?filter=Overdue")).items[0].paid).toBe(4000);
  expect((await get("student2", "fees")).total).toBe(0);
  const summaries = await Promise.all(
    ["student", "student2"].map((role) => get(role, "dashboard")),
  );
  expect(summaries.map((r) => r.metrics.Paid)).toEqual(["\u20b940", "\u20b90"]);
  expect(summaries.map((r) => r.metrics.Outstanding)).toEqual(["\u20b960", "\u20b90"]);
  expect(
    summaries.map((r) => r.charts.find((c) => c.title === "Payments by month").points.length),
  ).toEqual([1, 0]);
  await pay(6000, "DEF").expect(201);
  expect((await get("student", "fees?filter=Paid")).total).toBe(1);
  await call("admin", "delete", "fees/" + id, {}).expect(409);
  await call("faculty", "get", "fees").expect(403);
  expect((await get("accountant", "dashboard")).charts[0].points[0].value).toBe(100);
});
test("finance separates verified transfers from scholarships and restricts decisions", async () => {
  const { id } = (
    await call("admin", "post", "fees", {
      email: "student@college.test",
      amount: 25000,
      title: "Hostel deposit",
      due: "2024-08-20",
    }).expect(201)
  ).body.data;
  const path = "fees/" + id + "/";
  const apply = (role, kind, amount, detail) =>
    call(role, "post", path + "request", { kind, amount, detail });
  await apply("student2", "Transfer", 10000, "UTR0001").expect(404);
  await apply("student", "Transfer", 10000, "utr0001").expect(201);
  await apply("student", "Transfer", 10000, "UTR0001").expect(409);
  await apply("student", "Scholarship", 15000, "Merit scheme").expect(201);
  const row = (await get("accountant", "fees?filter=Scholarships")).items[0];
  expect(row.paid).toBe(0);
  const review = (role, n) =>
    call(role, "post", path + "review", {
      request: row.requests[n]._id,
      approve: true,
      decision: "Verified by office",
    });
  await review("student", 0).expect(403);
  await review("accountant", 0).expect(201);
  await review("admin", 0).expect(409);
  await review("admin", 1).expect(201);
  await call("student", "get", "fees/report").expect(403);
  const totals = (await get("accountant", "fees/report")).invoices.find((m) => m._id === "2024-08");
  expect(totals).toMatchObject({ paid: 10000, scholarships: 15000, outstanding: 0, overdue: 0 });
  expect((await get("student", "fees?filter=Paid&q=Hostel")).items[0].payments[0].reference).toBe(
    "UTR0001",
  );
  await call("admin", "post", path + "payments", { amount: 1, reference: "EXTRA" }).expect(409);
});
test("simulated checkout is disabled normally and restricted to disposable demo invoices", async () => {
  const { id } = (
    await call("admin", "post", "fees", {
      email: "student@college.test",
      title: "Demo checkout",
      amount: 2000,
      due: "2025-09-01",
    }).expect(201)
  ).body.data;
  const path = "fees/" + id + "/demo-checkout";
  const payload = {
    amount: 500,
    outcome: "Success",
    attempt: "14973a43-6746-423f-b0b6-62ce21819a3d",
  };
  await call("student", "post", path, payload).expect(404);
  const demo = createApp({ ...config, disposableDemo: true });
  const pay = (role, outcome) =>
    request(demo)
      .post("/api/" + path)
      .auth(tokens[role], { type: "bearer" })
      .set("Origin", config.CLIENT_ORIGIN)
      .send({ ...payload, outcome });
  await pay("student2", "Success").expect(404);
  await pay("student", "Declined").expect(409);
  await pay("student", "Success").expect(201);
  expect((await pay("student", "Success").expect(200)).body.data.replayed).toBe(true);
  expect((await get("student", "fees?q=Demo")).items[0].paid).toBe(500);
});
test("sandbox payments verify ownership, capture, retries and processed refunds", async () => {
  const { id } = (
    await call("admin", "post", "fees", {
      email: "student@college.test",
      title: "Gateway testing",
      amount: 12001,
      due: "2099-02-01",
    }).expect(201)
  ).body.data;
  const path = "fees/" + id + "/order";
  await call("student", "post", path, {}).expect(404);
  const order = "order_abcdef",
    payment = "pay_abcdef";
  const secret = randomToken(),
    hook = randomToken();
  const sign = (key, body) => createHmac("sha256", key).update(body).digest("hex");
  let created = 0;
  const record = {
    id: payment,
    order_id: order,
    amount: 12001,
    currency: "INR",
    method: "upi",
    status: "authorized",
    captured: false,
    amount_refunded: 0,
  };
  const refunds = [];
  const sandbox = createApp({
    ...config,
    PAYMENT_PROVIDER: "razorpay_test",
    RAZORPAY_KEY_ID: "rzp_test_Example",
    RAZORPAY_KEY_SECRET: secret,
    RAZORPAY_WEBHOOK_SECRET: hook,
    paymentTransport: async (url, options) => {
      const reply = (data) => ({ ok: true, json: async () => data });
      if (url.endsWith("/orders")) {
        created++;
        return reply({ ...JSON.parse(options.body), id: order, status: "created" });
      }
      if (url.endsWith("/orders/" + order + "/payments")) return reply({ items: [record] });
      if (url.endsWith("/payments/" + payment)) return reply(record);
      if (url.includes("/payments/" + payment + "/refunds?")) return reply({ items: refunds });
      throw Error("Unexpected payment request");
    },
  });
  const post = (role, endpoint, body = {}) =>
    request(sandbox)
      .post("/api/" + endpoint)
      .auth(tokens[role], { type: "bearer" })
      .set("Origin", config.CLIENT_ORIGIN)
      .send(body);
  const notify = (event, entity, valid = true) => {
    const raw = JSON.stringify({ event, payload: entity });
    return request(sandbox)
      .post("/api/payments/razorpay/webhook")
      .set("Content-Type", "application/json")
      .set("X-Razorpay-Signature", sign(hook, valid ? raw : raw + " "))
      .send(raw);
  };
  const read = async () => (await get("student", "fees?q=Gateway")).items[0];
  await post("admin", path).expect(403);
  await post("student2", path).expect(404);
  await post("student", path, { amount: 10 }).expect(400);
  expect((await post("student", path).expect(201)).body.data).toMatchObject({
    amount: 12001,
    order,
  });
  await post("student", path).expect(201);
  expect(created).toBe(1);
  const confirm = "fees/online/confirm",
    sync = "fees/online/reconcile";
  const callback = { order, payment, signature: sign(secret, order + "|" + payment) };
  await post("student2", sync, { order }).expect(404);
  await post("student", confirm, { ...callback, signature: "invalid" }).expect(400);
  await post("student", confirm, callback).expect(200);
  expect((await read()).paid).toBe(0);
  record.captured = true;
  record.status = "captured";
  const capture = (valid) => notify("payment.captured", { payment: { entity: record } }, valid);
  await capture(false).expect(400);
  record.amount = 100;
  await post("student", confirm, callback).expect(502);
  expect((await read()).paid).toBe(0);
  record.amount = 12001;
  await Promise.all([capture(true).expect(200), post("student", confirm, callback).expect(200)]);
  await capture(true).expect(200);
  const paid = await read();
  expect(paid.payments).toHaveLength(1);
  expect(paid.paid).toBe(12001);
  await post("student", path).expect(409);
  await post("admin", "fees/" + id + "/reversals", {
    payment: paid.payments[0]._id,
    amount: 10,
    reason: "Duplicate correction",
  }).expect(409);
  refunds.push({
    id: "rfnd_abc",
    payment_id: payment,
    amount: 201,
    currency: "INR",
    status: "processed",
  });
  record.amount_refunded = 201;
  await notify("refund.processed", { refund: { entity: refunds[0] } }).expect(200);
  await post("accountant", sync, { order }).expect(200);
  expect((await read()).paid).toBe(11800);
  expect((await read()).reversals).toHaveLength(1);
  expect((await read()).onlineOrders[0].state).toBe("Partially refunded");
  refunds.push({ ...refunds[0], id: "rfnd_xyz", amount: 11800, status: "pending" });
  await post("student", sync, { order }).expect(200);
  expect((await read()).paid).toBe(11800);
  refunds[1].status = "processed";
  record.status = "refunded";
  record.amount_refunded = 12001;
  await notify("refund.processed", { refund: { entity: refunds[1] } }).expect(200);
  await capture(true).expect(200);
  const final = await read();
  expect(final.paid).toBe(0);
  expect(final.payments).toHaveLength(1);
  expect(final.reversals).toHaveLength(2);
  expect(final.onlineOrders[0].state).toBe("Refunded");
  await mongoose.model("Invoice").deleteOne({ _id: id });
});
test("targeted notices and transaction audit", async () => {
  const data = { title: "Class update", body: "See you on Monday" };
  await call("faculty", "post", "notices", data).expect(403);
  await call("faculty", "post", "notices", { ...data, course: c3 }).expect(201);
  expect((await get("student", "notices")).total).toBe(0);
  await call("admin", "post", "notices", { ...data, batch: 2026, role: "student" }).expect(201);
  expect((await get("student", "notices?q=Class")).total).toBe(1);
  expect((await get("accountant", "notices")).total).toBe(0);
  await call("faculty", "get", "audit").expect(403);
  expect((await get("admin", "audit?filter=notices")).total).toBe(2);
  expect((await get("student", "dashboard")).metrics.Notices).toBe(1);
});
test("one 24-hour window for partial, bulk and reasoned department corrections", async () => {
  const base = { course: c1, date: "2020-05-04", period: 15 };
  const save = (role, version, status, reason) =>
    call(role, "post", reason === undefined ? "attendance" : "attendance/override", {
      ...base,
      rows: [{ student: users.student, version, status }],
      reason,
    });
  const results = await Promise.all([
    save("faculty", null, "Absent"),
    save("faculty", null, "Absent"),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(results.find((r) => r.status === 409).body.error.code).toBe("VERSION_CONFLICT");
  const first = await RegisterClock.findOne(base);
  expect(+first.lockedAt - Number(first.firstMarkedAt)).toBe(86400000);
  expect([-1000, 0, 1000].map((delta) => expired(first.lockedAt, +first.lockedAt + delta))).toEqual(
    [false, true, true],
  );
  await save("faculty", 0, "Present").expect(200);
  expect((await RegisterClock.findOne(base)).lockedAt).toEqual(first.lockedAt);
  const deadline = new Date(Date.now() - 1000);
  await RegisterClock.collection.updateOne(
    { _id: first._id },
    { $set: { lockedAt: deadline, firstMarkedAt: new Date(+deadline - 86400000) } },
  );
  expect((await save("faculty", 1, "Absent").expect(409)).body.error.code).toBe(
    "ATTENDANCE_LOCKED",
  );
  await call("faculty", "post", "attendance/fill", { ...base, status: "Present" }).expect(409);
  await save("hod", 1, "Excused", "").expect(400);
  await save("faculty", 1, "Excused", "Medical evidence").expect(403);
  await save("hod", 1, "Excused", "Medical evidence").expect(200);
  expect((await RegisterClock.findOne(base)).lockedAt).toEqual(deadline);
  const log = await RegisterChange.findOne({ register: first._id, revision: 3 });
  expect(log.changes[0]).toMatchObject({ before: "Present", after: "Excused" });
  await save("faculty", 2, "Present").expect(409);
  const path = "attendance/corrections";
  const data = {
    ...base,
    student: users.student,
    version: 2,
    proposed: "Present",
    reason: "Class sheet checked",
  };
  const { id } = (await call("faculty", "post", path, data).expect(201)).body.data;
  await call("faculty", "post", path, data).expect(409);
  expect((await get("student", path))[0].reason).toBeUndefined();
  expect(await get("student2", path)).toHaveLength(0);
  const alerts = (role) => get(role, "inbox?filter=Attendance");
  expect((await alerts("hod")).items[0].title).toContain("awaiting review");
  expect((await alerts("student")).total).toBe(0);
  const decision = { request: id, approve: true, decision: "Verified supporting record" };
  await call("faculty", "post", "attendance/decision", decision).expect(403);
  await call("hod", "post", "attendance/decision", decision).expect(200);
  await call("hod", "post", "attendance/decision", decision).expect(409);
  expect((await get("student", path))[0].status).toBe("Approved");
  for (const role of ["student", "faculty"]) {
    const alert = (await alerts(role)).items[0];
    expect(alert.title).toContain("approved");
    expect(alert.path).toBe("/attendance");
    expect(JSON.stringify(alert)).not.toContain(data.reason);
    expect(JSON.stringify(alert)).not.toContain(decision.decision);
  }
  for (const role of ["hod", "student2", "faculty2", "admin"])
    expect((await alerts(role)).total).toBe(0);
  expect((await RegisterClock.findOne(base)).lockedAt).toEqual(deadline);
  await save("hod", 3, "Excused", "Restore previous record").expect(200);
});
test("class-wide attendance fills only missing records and performance stays course scoped", async () => {
  const data = { course: c1, date: "2020-02-03", period: 14 };
  await call("faculty", "post", "attendance", {
    ...data,
    rows: [{ student: users.student, version: null, status: "Excused" }],
  }).expect(200);
  const fill = (role) => call(role, "post", "attendance/fill", { ...data, status: "Present" });
  await fill("student").expect(403);
  await fill("faculty2").expect(404);
  expect((await fill("faculty").expect(200)).body.data.saved).toBe(1);
  await fill("faculty").expect(409);
  const rows = await get(
    "faculty",
    "attendance?course=" + c1 + "&date=" + data.date + "&period=14",
  );
  expect(rows.items.find((x) => String(x._id) === users.student).status).toBe("Excused");
  await call("faculty2", "get", "performance?course=" + c1).expect(404);
  await call("student", "get", "performance?course=" + c1).expect(403);
  expect((await get("faculty", "performance?course=" + c1)).stats.students).toBe(2);
});
test("only the assigned teacher can extend a deadline, and stale edits fail", async () => {
  const id = (
    await call("faculty", "post", "assignments", {
      course: c1,
      title: "Deadline test",
      body: "Read",
      due: "2098-01-01",
      maximum: 20,
    })
  ).body.data.id;
  const change = (role) =>
    call(role, "patch", "assignments/" + id + "/deadline", {
      previous: "2098-01-01",
      due: "2098-01-02",
    });
  await change("faculty2").expect(404);
  await change("faculty").expect(200);
  await change("faculty").expect(409);
  expect((await get("faculty", "dashboard")).deadlines.some((d) => d._id === id)).toBe(true);
});
test("student documents isolate results and dashboard shows only current courses", async () => {
  await call("faculty", "get", "documents").expect(403);
  const report = await get("student", "documents");
  expect(report.enrollment.rollNumber).toBe("STUDENT");
  expect(report.programs[0].gpa).toBe(7.11);
  expect(report.courses.some((c) => c.total === 90)).toBe(true);
  const other = await get("student2", "documents");
  expect(other.courses.every((c) => c.total === null)).toBe(true);
  const { day, metrics } = await get("student", "dashboard");
  expect(day.attendance.length).toBe(metrics.Courses);
  expect(day.attendance.some((c) => c._id === String(c5))).toBe(false);
  expect(day.tasks.every((t) => t.due >= day.date)).toBe(true);
});
test("ungraded schedules can be refreshed and cancelled without leaving seat assignments", async () => {
  const body = {
    course: c2,
    version: null,
    title: "Written paper",
    room: "R12",
    date: "2090-05-02",
    start: "10:00",
    end: "11:00",
    capacity: 4,
  };
  const copy = await Course.findById(c2).select("-_id -__v -createdAt -updatedAt").lean();
  const temp = await Course.create({ ...copy, code: "CS199" });
  body.course = temp.id;
  await call("admin", "post", "exams", {
    ...body,
    invigilatorEmail: "student@college.test",
  }).expect(400);
  body.invigilatorEmail = "faculty@college.test";
  body.date = new Date(Date.parse(today()) + 86400000).toISOString().slice(0, 10);
  const id = (await call("admin", "post", "exams", body).expect(200)).body.data.id;
  const duties = "exams?filter=Duties";
  const group = await Course.findById(c3)
    .select("department program batch semester section -_id")
    .lean();
  const extra = await Enrollment.create({
    ...group,
    student: new mongoose.Types.ObjectId(),
    rollNumber: "B001",
  });
  const parallel = { ...body, course: c3, room: "OTHER", invigilatorEmail: null };
  // The invigilator for CS199 teaches CS103. Only the staff member overlaps.
  await call("admin", "post", "exams", parallel).expect(409);
  const adjacent = await call("admin", "post", "exams", {
    ...parallel,
    start: body.end,
    end: "12:00",
  }).expect(200);
  await call("admin", "post", "exams/" + adjacent.body.data.id + "/cancel", { version: 0 }).expect(
    200,
  );
  await extra.deleteOne();
  await call("student", "get", duties).expect(403);
  expect((await get("faculty", duties)).items[0].duty).toBe(true);
  expect((await get("faculty", "inbox?filter=Exam")).items[0].path).toBe("/exams?view=duties");
  const seats = "exams/" + id + "/seating";
  expect((await get("faculty", seats)).items[0]).toEqual({
    seat: 1,
    rollNumber: "STUDENT",
    name: "student",
  });
  await call("student", "get", seats).expect(403);
  await call("faculty", "get", "exams/" + id + "/report").expect(404);
  await call("faculty", "get", "exams?exam=" + id).expect(404);
  await call("hod", "post", "exams", {
    ...body,
    version: 0,
    room: "R15",
    invigilatorEmail: null,
  }).expect(200);
  await call("faculty", "get", seats).expect(404);
  expect((await get("faculty", duties)).total).toBe(0);
  const row = (await get("student", "exams?q=CS199")).items[0];
  expect(row.room).toBe("R15");
  expect((await get("faculty2", "marks?course=" + temp.id)).exam.phase).toBe("Scheduled");
  await call("faculty2", "post", "exams/" + id + "/submit", { version: 1 }).expect(409);
  await call("admin", "post", "exams/" + id + "/cancel", { version: 1 }).expect(200);
  expect((await get("student", "exams?q=CS199")).total).toBe(0);
  await Course.deleteOne({ _id: temp._id });
});
test("exam seating, publication, per-student holds and revaluation", async () => {
  const plan = {
    course: c1,
    version: null,
    title: "Final",
    date: "2025-06-03",
    start: "09:00",
    end: "12:00",
    room: "North",
    capacity: 2,
  };
  const post = (role, payload) => call(role, "post", "exams", payload);
  await post("faculty", plan).expect(403);
  await post("admin", { ...plan, capacity: 1 }).expect(409);
  const id = (await post("hod", plan).expect(200)).body.data.id;
  await post("admin", { ...plan, course: c2, room: "South" }).expect(409);
  const path = "exams/" + id + "/";
  const sheet = async () => (await get("student", "documents")).courses.find((r) => r._id === c1);
  expect((await sheet()).total).toBeNull();
  const card = (await get("student", "exams")).items[0];
  expect(card.seat).toBe(1);
  expect(card.candidates).toBeUndefined();
  expect(card.total).toBeUndefined();
  await call("student", "get", "exams?exam=" + id).expect(403);
  await call("student", "get", path + "report").expect(403);
  await call("faculty2", "get", path + "report").expect(404);
  const act = (role, a, version, fields = {}) =>
    call(role, "post", path + a, { version, ...fields });
  await act("faculty", "submit", 0).expect(409);
  await act("faculty", "score", 0, { student: users.student2, internal: 15, external: 45 }).expect(
    200,
  );
  await act("faculty", "submit", 0).expect(409);
  await act("faculty", "submit", 1).expect(200);
  const register = await get("faculty", "exams?exam=" + id + "&size=1");
  expect(register.stats.graded).toBe(2);
  expect(register.items).toHaveLength(1);
  expect(Object.values(register.stats.bands).reduce((n, v) => n + v, 0)).toBe(2);
  await act("admin", "publish", 2).expect(409);
  await act("faculty", "approve", 2).expect(403);
  await act("hod", "approve", 2).expect(200);
  const student = users.student;
  await act("admin", "hold", 3, { student, held: true }).expect(200);
  await act("admin", "publish", 4).expect(200);
  expect((await sheet()).total).toBeNull();
  expect((await get("student", "insights?course=" + c1)).items[0].total).toBeNull();
  expect((await get("faculty", "performance?course=" + c1 + "&report=all")).stats.mean).toBe(60);
  expect((await get("student2", "exams")).items[0].total).toBe(60);
  await act("student", "request", 5, { note: "Review" }).expect(409);
  await act("admin", "hold", 5, { student, held: false }).expect(200);
  await act("student", "request", 6, { note: "Review" }).expect(200);
  await act("hod", "resolve", 7, { student, internal: 25, external: 67, note: "Rechecked" }).expect(
    200,
  );
  expect((await sheet()).total).toBe(92);
  expect((await get("faculty", path + "report")).items[0].original).toBe(90);
  await call("faculty", "post", "marks", {
    course: c1,
    rows: [{ student, version: 0, internal: 1, external: 1 }],
  }).expect(409);
});
test("moderated results release on time and supplementary grades preserve the original attempt", async () => {
  const copy = await Course.findById(c1).select("-_id -__v -createdAt -updatedAt").lean();
  const course = await Course.create({ ...copy, code: "CS198" });
  const plan = {
    course: course.id,
    version: null,
    title: "Regular",
    room: "West",
    capacity: 2,
    date: "2025-06-04",
    start: "10:00",
    end: "12:00",
    internalMax: 40,
  };
  const post = (body) => call("admin", "post", "exams", body);
  await post({ ...plan, checkAttendance: true }).expect(409);
  const id = (await post(plan).expect(200)).body.data.id;
  const act = (role, exam, a, version, body = {}) =>
    call(role, "post", "exams/" + exam + "/" + a, { version, ...body });
  const score = (exam, v, student, external) =>
    act("faculty", exam, "score", v, { student, internal: 10, external });
  await score(id, 0, users.student, 61).expect(400);
  await score(id, 0, users.student, 20).expect(200);
  await score(id, 1, users.student2, 50).expect(200);
  await act("faculty", id, "submit", 2).expect(200);
  await act("hod", id, "return", 3, { note: "Verify first row" }).expect(200);
  await act("faculty", id, "submit", 4).expect(200);
  await act("hod", id, "approve", 5, { note: "Verified" }).expect(200);
  const publishAt = new Date(Date.now() + 3600000).toISOString();
  await act("faculty", id, "release", 6, { publishAt }).expect(403);
  await act("admin", id, "release", 6, { publishAt }).expect(200);
  const rows = async (role = "student") => (await get(role, "exams?q=CS198&order=desc")).items;
  expect((await rows())[0].total).toBeUndefined();
  expect((await rows())[0].moderation).toBeUndefined();
  const result = async () =>
    (await get("student", "documents")).courses.find((r) => r._id === course.id).total;
  expect(await result()).toBeNull();
  await Exam.updateOne({ _id: id }, { publishAt: new Date(Date.now() - 1000) });
  // Concurrent marks requests must publish a newly due exam exactly once.
  const readers = Array.from({ length: 8 }, async () => {
    const report = await get("student", "marks/mine?q=CS198");
    return report.items.find((row) => row._id === course.id).total;
  });
  expect(await Promise.all(readers)).toEqual(Array(8).fill(30));
  const v = (await rows())[0].version;
  expect(v).toBe(8);
  expect(await result()).toBe(30);
  await act("student2", id, "backlog", v).expect(409);
  await act("student", id, "backlog", v).expect(200);
  const next = { ...plan, source: id, title: "Repeat", date: "2025-06-05" };
  const retake = (await post(next).expect(200)).body.data.id;
  await post(next).expect(409);
  expect(await rows("student2")).toHaveLength(1);
  await score(retake, 0, users.student, 56).expect(200);
  expect(await result()).toBe(30);
  expect((await rows()).find((x) => x.source).total).toBeUndefined();
  await act("faculty", retake, "submit", 1).expect(200);
  await act("hod", retake, "approve", 2).expect(200);
  await act("admin", retake, "publish", 3).expect(200);
  expect(await result()).toBe(66);
  expect((await rows()).map((r) => r.total)).toEqual([66, 30]);
  await Supplement.deleteMany({ course: course.id });
  await Mark.deleteMany({ course: course.id });
  await Exam.deleteMany({ course: course.id });
  await course.deleteOne();
});
test("forecast requires three reviews and compares independent three-score windows", () => {
  expect(forecast([90, 50]).prediction).toBeNull();
  expect(forecast([90, 90, 90, 100, 50, 0])).toEqual({
    prediction: 50,
    delta: -40,
    recent: [100, 50, 0],
  });
});
test("analytics isolates learners and exports all matching rows across pages", async () => {
  const path = "insights?course=" + c2;
  await call("student", "get", "insights?course=" + c3).expect(404);
  await call("student", "get", path + "&student=" + users.student2).expect(400);
  await call("faculty2", "get", "performance?report=all&course=" + c1).expect(404);
  for (const [i, score] of [10, 10, 0, null].entries()) {
    const task = (
      await call("faculty2", "post", "assignments", {
        course: c2,
        title: "Review " + i,
        maximum: i === 1 ? 20 : 10,
        body: "Practice",
        due: "2099-01-01",
      }).expect(201)
    ).body.data;
    const answer = (
      await call("student", "post", "assignments/" + task.id + "/submit", {
        body: "My work",
      }).expect(201)
    ).body.data;
    if (score !== null)
      await call("faculty2", "patch", "submissions/" + answer.id + "/review", {
        score,
        feedback: "Reviewed",
        version: 0,
      }).expect(200);
  }
  const mine = await get("student", path);
  expect(mine.stats.students).toBe(1);
  expect(mine.items[0]).toMatchObject({
    prediction: 50,
    reviewed: 3,
    overdue: 0,
    recent: [100, 50, 0],
  });
  expect((await get("student2", path)).items[0].prediction).toBeNull();
  const all = "performance?course=" + c2 + "&report=all&page=2&size=1";
  expect((await get("faculty2", all)).items).toHaveLength(2);
  expect((await get("admin", all + "&q=student2")).items).toHaveLength(1);
});
test("session validation, atomic student import and guarded promotion", async () => {
  const term = { name: "Current", start: "2020-01-01", end: "2090-01-01" };
  await call("faculty", "post", "terms", term).expect(403);
  const id = (await call("admin", "post", "terms", term).expect(200)).body.data.id;
  await call("admin", "post", "terms", { ...term, name: "Conflict" }).expect(409);
  const group = { code: "BT", section: "D", batch: 2026, semester: 1, term: id };
  const input = {
    ...group,
    rows: [{ name: "Demo Student", email: "import@college.test", rollNumber: "ABC" }],
  };
  const save = (payload) => call("admin", "post", "administration/import", payload);
  await call("hod", "post", "administration/import", input).expect(403);
  const preview = (await save(input).expect(200)).body.data;
  expect(await User.exists({ email: input.rows[0].email })).toBeNull();
  await save({ ...input, section: "E", confirm: preview.digest }).expect(409);
  const imported = (await save({ ...input, confirm: preview.digest }).expect(200)).body.data;
  expect(imported.credentials).toHaveLength(1);
  await save(input).expect(409);
  const promote = (payload) => call("admin", "post", "administration/promote", payload);
  await promote(group).expect(409);
  const old = { ...group, section: "A" };
  const roster = (await promote(old).expect(200)).body.data;
  await promote({ ...old, confirm: roster.digest }).expect(200);
  expect(await Enrollment.countDocuments({ semester: 2, term: id })).toBe(2);
  const promoted = await Enrollment.findOne({ student: users.student })
    .select("+transitions.archive")
    .lean();
  expect(promoted.transitions.at(-1).archive.courses.map(String)).toEqual(
    expect.arrayContaining([c1, c2]),
  );
  expect(promoted.transitions.at(-1).archive.courses.map(String)).not.toContain(c3);
  await Enrollment.collection.updateOne(
    { _id: promoted._id },
    { $set: { createdAt: new Date("2021-01-01") } },
  );
  expect((await get("student", "timetable?asOf=2022-03-02")).items.map((s) => s.course)).toContain(
    c1,
  );
  expect((await get("student", "profile")).enrollment.term.name).toBe("Current");
  expect((await get("admin", "audit?filter=administration")).total).toBe(2);
  await promote({ ...old, confirm: roster.digest }).expect(400);
});
test.each(["Library", "Hostel", "Transport"])(
  "%s protects allocation privacy, capacity and history",
  async (kind) => {
    const data = { kind, name: kind + " test", code: "T01", details: "Demo", capacity: 1 };
    const create = (role) => call(role, "post", "campus", data);
    await create("student").expect(403);
    const id = (await create("admin").expect(201)).body.data.id;
    const act = (role, id, action, version, extra = {}) =>
      call(role, "post", "campus/" + id + "/" + action, { version, ...extra });
    const path = "campus?kind=" + kind + "&view=";
    await call("faculty", "get", path + "catalog").expect(403);
    const a = (await act("student", id, "request", 0).expect(200)).body.data.id;
    await act("student", id, "request", 0).expect(409);
    await act("student2", a, "cancel", 0).expect(404);
    expect((await get("student2", path + "activity")).total).toBe(0);
    if (kind === "Library") {
      const dashboards = await Promise.all(
        ["student", "student2"].map((role) => get(role, "dashboard")),
      );
      expect(dashboards.map((r) => r.metrics["Service requests"])).toEqual([1, 0]);
    }
    const b = (await act("student2", id, "request", 0).expect(200)).body.data.id;
    const due = { due: "2090-01-01" };
    await act("student", a, "approve", 0, due).expect(403);
    await act("admin", id, "archive", 0).expect(409);
    const results = await Promise.all([a, b].map((key) => act("admin", key, "approve", 0, due)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results[0].status === 200 ? a : b;
    const other = winner === a ? b : a;
    expect((await get("admin", path + "catalog&filter=Full")).total).toBe(1);
    expect((await get("admin", path + "activity&filter=Active")).items[0].unit).toBe(1);
    const pass = (await call("admin", "post", "registry/pass", { allocation: winner }).expect(200))
      .body.data;
    const verify = () =>
      request(app).post("/api/public/verify").set("Origin", config.CLIENT_ORIGIN).send(pass);
    expect((await verify().expect(200)).body.data.status).toBe("Valid");
    if (kind === "Library") expect(winner).toBe(a);
    await act("admin", winner, "renew", 1, { due: "2090-02-01" }).expect(
      kind === "Library" ? 409 : 200,
    );
    const current = kind === "Library" ? 1 : 2;
    await act("admin", winner, "close", current - 1).expect(409);
    await act("admin", winner, "close", current).expect(200);
    expect((await verify().expect(200)).body.data.status).toBe("Inactive");
    await act("admin", other, "approve", 0, due).expect(200);
    await act("admin", other, "close", 1).expect(200);
    const row = (await get("admin", path + "catalog&q=T01")).items[0];
    expect(row.used).toBe(0);
    await act("admin", id, "archive", row.__v).expect(200);
    expect((await get("student", path + "catalog")).total).toBe(0);
    expect((await get("student", path + "activity&filter=Closed")).total).toBe(1);
  },
);
test("library reservations survive full stock, prevent queue jumping and freeze late estimates", async () => {
  const data = {
    kind: "Library",
    name: "Queue test",
    author: "Synthetic Writer",
    publisher: "Learning Press",
    code: "QUEUE",
    details: "Shelf 2",
    capacity: 1,
    dailyFine: 3,
  };
  const id = (await call("admin", "post", "campus", data).expect(201)).body.data.id;
  const act = (role, key, action, version, extra = {}) =>
    call(role, "post", "campus/" + key + "/" + action, { version, ...extra });
  const due = "2099-01-01",
    issue = { email: "student@college.test", due };
  const loan = (await act("admin", id, "assign", 0, issue).expect(200)).body.data.id;
  const reservation = (await act("student2", id, "request", 1).expect(200)).body.data.id;
  expect(
    (await get("student2", "campus?kind=Library&view=catalog&filter=All%20loaned&q=QUEUE")).total,
  ).toBe(1);
  const mine = async (role) =>
    (await get(role, "campus?kind=Library&view=activity&q=QUEUE")).items[0];
  expect(await mine("student2")).toMatchObject({ position: 1, ready: false });
  const past = new Date(Date.parse(today()) - 2 * 86400000).toISOString().slice(0, 10);
  await Allocation.updateOne({ _id: loan }, { $set: { due: past } });
  expect(await mine("student")).toMatchObject({ lateDays: 2, fine: 6 });
  await call("student", "get", "campus/library/report").expect(403);
  expect((await get("admin", "campus/library/report")).summary).toMatchObject({
    estimated: 6,
    overdue: 1,
  });
  await act("admin", loan, "close", 0).expect(200);
  expect(await mine("student")).toMatchObject({ status: "Closed", fine: 6 });
  expect(
    (await get("student", "campus?kind=Library&view=catalog&q=Writer%20Press&match=All")).total,
  ).toBe(1);
  await act("admin", loan, "fine", 1).expect(200);
  await act("admin", loan, "fine", 2).expect(409);
  expect((await Invoice.findById((await mine("student")).fineInvoice)).amount).toBe(600);
  expect(await mine("student2")).toMatchObject({ ready: true });
  expect(
    (await get("student2", "campus?kind=Library&view=catalog&filter=On%20shelf&q=QUEUE")).items[0]
      .waiting,
  ).toBe(1);
  expect((await get("student2", "inbox?q=Queue%20test")).total).toBe(1);
  await act("admin", id, "assign", 2, issue).expect(409);
  await act("admin", reservation, "approve", 0, { due }).expect(200);
  await act("admin", reservation, "renew", 1, { due: "2099-02-02" }).expect(200);
  await act("admin", reservation, "close", 2).expect(200);
});
test("office can allocate directly, students can cancel and historical details persist", async () => {
  const item = {
    kind: "Hostel",
    name: "East Hall",
    details: "First floor",
    code: "E201",
    capacity: 2,
  };
  const create = async (data) =>
    (await call("admin", "post", "campus", data).expect(201)).body.data.id;
  const first = await create(item),
    second = await create({ ...item, code: "E202" });
  const act = (role, id, action, version, extra = {}) =>
    call(role, "post", "campus/" + id + "/" + action, { version, ...extra });
  const details = { email: "student@college.test", due: "2090-01-01" };
  const request = (await act("student", first, "request", 0).expect(200)).body.data.id;
  await act("admin", second, "assign", 0, details).expect(409);
  await act("student", request, "cancel", 0).expect(200);
  const allocation = (await act("admin", first, "assign", 0, details).expect(200)).body.data.id;
  await act("student", second, "request", 0).expect(409);
  await act("admin", allocation, "close", 0).expect(200);
  await act("admin", first, "edit", 2, {
    name: "West Hall",
    capacity: 3,
    details: "New wing",
  }).expect(200);
  const records = await get("student", "campus?kind=Hostel&view=activity&q=E201");
  expect(records.items.every((r) => r.facility.name === "East Hall")).toBe(true);
  const pending = (await act("student", second, "request", 0).expect(200)).body.data.id;
  await act("admin", pending, "decline", 0, { decision: "Under repair" }).expect(200);
  expect(
    (await get("student", "campus?kind=Hostel&view=activity&filter=Declined")).items[0].decision,
  ).toBe("Under repair");
});
test.each(["Hostel", "Transport"])(
  "%s transfers preserve current occupancy until atomic approval",
  async (kind) => {
    const route = kind === "Transport";
    const create = (code, extra = {}) =>
      call("admin", "post", "campus", {
        kind,
        name: "North " + code,
        code,
        details: "Campus",
        capacity: 2,
        ...extra,
      });
    const act = (role, id, action, version, extra = {}) =>
      call(role, "post", "campus/" + id + "/" + action, { version, ...extra });
    const a = (await create("SWAP1").expect(201)).body.data.id;
    const pickup = route ? { pickup: "08:30 Gate 2" } : {};
    await create("BAD", { stops: ["09:00 Stop", "08:00 Gate"] }).expect(400);
    const b = (
      await create("SWAP2", route ? { stops: ["08:00 Gate 1", pickup.pickup] } : {}).expect(201)
    ).body.data.id;
    const due = "2099-01-01";
    const previous = (
      await act("admin", a, "assign", 0, { unit: 2, email: "student@college.test", due }).expect(
        200,
      )
    ).body.data.id;
    const catalog = "campus?kind=" + kind + "&view=catalog&q=SWAP";
    const report = catalog + "&report=all";
    await call("student", "get", report).expect(403);
    expect((await get("student", catalog)).items[1].previous).toBe(previous);
    await act("student2", b, "transfer", 0, { previous, ...pickup }).expect(404);
    await act("student", b, "transfer", 0, { previous, pickup: "11:00 Unknown" }).expect(400);
    const move = async () =>
      (await act("student", b, "transfer", 0, { previous, ...pickup }).expect(200)).body.data.id;
    await act("student", await move(), "cancel", 0).expect(200);
    const pending = await move();
    const pass = (
      await call("admin", "post", "registry/pass", { allocation: previous }).expect(200)
    ).body.data;
    const verify = async () =>
      (
        await request(app)
          .post("/api/public/verify")
          .set("Origin", config.CLIENT_ORIGIN)
          .send(pass)
          .expect(200)
      ).body.data.status;
    expect(await verify()).toBe("Valid");
    await act("admin", previous, "close", 0).expect(409);
    await act("admin", pending, "approve", 0, { due, unit: 3 }).expect(409);
    const before = (await get("admin", report)).items;
    expect(before[0].used).toBe(1);
    expect(before[1]).toMatchObject({ used: 0, transfers: 1 });
    const occupied = (
      await act("admin", b, "assign", 0, {
        email: "student2@college.test",
        unit: 2,
        due,
        ...pickup,
      }).expect(200)
    ).body.data.id;
    await act("admin", pending, "approve", 0, { due, unit: 2 }).expect(409);
    expect(await verify()).toBe("Valid");
    await act("admin", occupied, "close", 0).expect(200);
    await act("admin", pending, "approve", 0, { due, unit: 2 }).expect(200);
    expect(await verify()).toBe("Inactive");
    expect((await get("admin", report)).items.map((x) => x.used)).toEqual([0, 1]);
    const path = "campus?kind=" + kind + "&view=activity&filter=Active";
    expect((await get("student", path)).items[0]).toMatchObject({
      unit: 2,
      fromCode: "SWAP1",
      ...pickup,
    });
    await act("admin", pending, "close", 1).expect(200);
  },
);
test("parent access requires an explicit current link and never includes pending results", async () => {
  const body = { parent: "parent@college.test", student: "student@college.test" };
  await call("parent", "post", "family", body).expect(403);
  const { id } = (await call("admin", "post", "family", body).expect(201)).body.data;
  await call("admin", "post", "family", body).expect(409);
  expect((await get("parent", "family")).total).toBe(1);
  expect((await get("parent2", "family")).total).toBe(0);
  await call("parent2", "get", "family/" + id).expect(404);
  await call("parent", "get", "fees").expect(403);
  await call("admin", "post", "notices", {
    title: "Meeting",
    body: "Hall 2",
    role: "parent",
    meetingDate: "2099-03-04",
  }).expect(201);
  const summary = await get("parent", "family/" + id);
  expect(summary.meetings).toEqual(
    expect.arrayContaining([expect.objectContaining({ meetingDate: "2099-03-04" })]),
  );
  expect(summary.grades.every((m) => m.total !== null)).toBe(true);
  expect(summary.fees.payments).toBeUndefined();
  expect(summary.enrollment.rollNumber).toBe("STUDENT");
  await call("admin", "delete", "family/" + id, {}).expect(200);
  await call("parent", "get", "family/" + id).expect(404);
});
test("opt-in email respects targeting and expiry and does not send twice", async () => {
  await call("parent", "post", "notifications", { enabled: true }).expect(409);
  const settings = { ...config, MAIL_FROM: "alerts@college.test", RESEND_API_KEY: "mock" };
  const enabled = createApp(settings);
  const subscribe = (value) =>
    request(enabled)
      .post("/api/notifications")
      .auth(tokens.parent, { type: "bearer" })
      .set("Origin", config.CLIENT_ORIGIN)
      .send({ enabled: value });
  await subscribe(true).expect(200);
  const time = new Date(Date.now() - 120000);
  await Subscription.updateOne({ user: users.parent }, { checked: time, since: time });
  const fields = {
    title: "Family day",
    body: "Private message",
    author: users.admin,
    important: true,
    createdAt: new Date(Date.now() - 30000),
  };
  await Notice.create({ ...fields, role: "parent", expires: "2020-01-01" });
  await Notice.create({ ...fields, role: "student" });
  const out = [];
  const send = async (url, options) => {
    out.push(JSON.parse(options.body));
    return { ok: true };
  };
  await dispatch(settings, send);
  expect(out).toHaveLength(0);
  await Notice.create({ ...fields, role: "parent" });
  await Subscription.updateOne({ user: users.parent }, { checked: time });
  const worker = (mode) =>
    spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL("./notice-worker.mjs", import.meta.url)),
        db.getUri("sidex_payment_sandbox"),
        mode,
      ],
      { encoding: "utf8", timeout: 15000 },
    );
  const interrupted = worker("crash");
  expect(interrupted.stderr).not.toMatch(/Error:/);
  expect(interrupted.status).toBe(73);
  expect(interrupted.stdout.trim()).toMatch(/^notice-/);
  await dispatch(settings, send);
  expect(out).toHaveLength(0);
  await Subscription.updateOne({ user: users.parent }, { noticeLease: new Date(0) });
  const recovered = worker("recover");
  expect(recovered.status).toBe(0);
  expect(recovered.stdout).toBe(interrupted.stdout);
  await dispatch(settings, send);
  expect(out).toHaveLength(0);
  await Subscription.updateOne({ user: users.parent }, { checked: time });
  await dispatch(settings, send);
  await dispatch(settings, send);
  expect(out).toHaveLength(1);
  expect(out[0].to).toEqual(["parent@college.test"]);
  expect(out[0].text).not.toContain(fields.body);
  expect((await get("parent", "notices?filter=Important")).total).toBe(1);
  await Subscription.updateOne(
    { user: users.parent },
    { checked: time, noticeLease: new Date(Date.now() - 1) },
  );
  const keys = [];
  const outage = async (_, opts) => {
    keys.push(opts.headers["Idempotency-Key"]);
    return { ok: false, status: 503 };
  };
  await Promise.all([dispatch(settings, outage), dispatch(settings, outage)]);
  expect(keys.length).toBe(1);
  const now = Date.now();
  for (let i = 1; i <= 4; i++) await dispatch(settings, outage, new Date(now + 3600000 * i));
  expect(keys.length).toBe(5);
  expect(new Set(keys).size).toBe(1);
  await call("student", "get", "notifications/failures").expect(403);
  const job = (await get("super_admin", "notifications/failures")).notice.items[0];
  expect(job.noticeAttempts).toBe(5);
  expect(job.user).toBeUndefined();
  const retry = () =>
    request(enabled)
      .post("/api/notifications/retry")
      .auth(tokens.super_admin, { type: "bearer" })
      .set("Origin", config.CLIENT_ORIGIN)
      .send({ subscription: job._id, kind: "notice", failedAt: job.noticeFailed });
  await retry().expect(200);
  await retry().expect(409);
  await Promise.all([dispatch(settings, send), dispatch(settings, send)]);
  expect(out).toHaveLength(2);
  expect((await get("super_admin", "notifications/failures")).notice.total).toBe(0);
  await subscribe(false).expect(200);
  expect((await get("parent", "notifications")).enabled).toBe(false);
});
test("saved resumes are private and removable", async () => {
  const url = "https://example.org/resume";
  const save = (role, url) => call(role, "post", "careers/resume", { url });
  await save("admin", url).expect(403);
  await save("student", "https://user:pass@example.org").expect(400);
  await save("student", url).expect(200);
  expect((await get("student", "careers?view=openings")).resume).toBe(url);
  expect((await get("student2", "careers?view=openings")).resume).toBe("");
  await save("student", null).expect(200);
  expect((await get("student", "careers?view=openings")).resume).toBe("");
});
test("careers protects company contacts, eligibility, application decisions and internship history", async () => {
  const company = { name: "Demo Labs", sector: "Technology", email: "office@demo.test" };
  const post = (role, path, data) => call(role, "post", "careers" + path, data);
  await post("student", "", company).expect(403);
  const id = (await post("admin", "", company).expect(201)).body.data.id;
  const action = (role, key, verb, version, data = {}) =>
    post(role, "/" + key + "/" + verb, { version, ...data });
  const fields = {
    title: "Web developer",
    location: "Remote",
    compensation: "Paid",
    kind: "Internship",
    semester: 1,
    description: "Build applications",
    deadline: "2090-02-10",
  };
  const opening = (await action("admin", id, "post", 0, fields).expect(201)).body.data.id;
  const job = (
    await action("admin", id, "post", 0, { ...fields, kind: "Placement", semester: 8 }).expect(201)
  ).body.data.id;
  await action("admin", id, "archive", 0).expect(409);
  await call("parent", "get", "careers?view=openings").expect(403);
  await call("student", "get", "careers?view=companies").expect(403);
  const listings = await get("student", "careers?view=openings&kind=Internship&q=Demo");
  expect(listings.total).toBe(1);
  expect(listings.items[0].company.email).toBeUndefined();
  const response = { statement: "My project", resume: "https://example.org/mycv" };
  await action("student", job, "apply", 0, response).expect(403);
  await action("student", opening, "apply", 0, {
    ...response,
    portfolio: "javascript:example",
  }).expect(400);
  const appId = (await action("student", opening, "apply", 0, response).expect(201)).body.data.id;
  await action("student", opening, "apply", 0, response).expect(409);
  expect((await get("student2", "careers?view=applications")).total).toBe(0);
  const move = (role, status, version, date) =>
    action(role, appId, role.startsWith("student") ? "respond" : "review", version, {
      status,
      note: "Confirmed",
      date,
    });
  await move("student2", "Withdrawn", 0).expect(404);
  await move("admin", "Offered", 0).expect(409);
  await move("admin", "Shortlisted", 0).expect(200);
  await move("admin", "Rejected", 0).expect(409);
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  await move("admin", "Interview", 1, today).expect(400);
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  const interview = (version, start) =>
    action("admin", appId, "review", version, {
      status: "Interview",
      date: tomorrow,
      start,
      note: "Hall A",
    });
  await interview(1, "10:00").expect(200);
  const record = (role, version) =>
    call(role, "post", "careers/" + appId + "/attendance", { attendance: "Present", version });
  await record("student", 2).expect(403);
  await record("admin", 2).expect(409);
  const second = (
    await action("admin", id, "post", 0, {
      ...fields,
      kind: "Placement",
      title: "Designer",
    }).expect(201)
  ).body.data.id;
  const other = (await action("student", second, "apply", 0, response).expect(201)).body.data.id;
  await action("admin", other, "review", 0, { status: "Shortlisted", note: "Next round" }).expect(
    200,
  );
  await action("admin", other, "review", 1, {
    status: "Interview",
    start: "10:00",
    date: tomorrow,
    note: "Hall B",
  }).expect(409);
  await action("admin", second, "close", 0).expect(200);
  await interview(2, "11:00").expect(200);
  expect((await get("student", "inbox?filter=Interview")).items[0].detail).toContain("11:00");
  expect((await get("student", "inbox?filter=Interview")).items[0].path).toBe(
    "/careers?view=applications",
  );
  expect((await get("student2", "inbox?filter=Interview")).total).toBe(0);
  await mongoose
    .model("Application")
    .updateOne({ _id: appId }, { $set: { "history.3.date": today, "history.3.start": "00:00" } });
  await record("admin", 3).expect(400);
  const pass = () => call("student", "post", "careers/" + appId + "/pass", {});
  const first = (await pass().expect(200)).body.data.code;
  const code = (await pass().expect(200)).body.data.code;
  const scan = (code) =>
    call("admin", "post", "careers/" + appId + "/attendance", {
      attendance: "Present",
      version: 3,
      code,
    });
  await scan(first).expect(409);
  await scan(code.replace("Interview", "Exit")).expect(409);
  await scan(code).expect(200);
  await record("admin", 4).expect(409);
  const offer = (letter) =>
    action("admin", appId, "review", 4, { status: "Offered", letter, note: "Offer" });
  await offer("javascript:alert(1)").expect(400);
  await offer("https://example.org/offer").expect(200);
  const dashboards = await Promise.all(
    ["student", "student2"].map((role) => get(role, "dashboard")),
  );
  expect(dashboards.map((r) => r.metrics["Pending offers"])).toEqual([1, 0]);
  expect((await get("student", "inbox?filter=Offer")).total).toBe(1);
  await move("student", "Accepted", 5).expect(200);
  expect((await get("student", "inbox?filter=Offer")).total).toBe(0);
  await move("admin", "Joined", 6, today).expect(200);
  await move("admin", "Completed", 7, today).expect(200);
  expect((await get("admin", "careers?view=applications&kind=Internship")).summary).toMatchObject({
    Interview: 1,
    Present: 1,
    Offered: 1,
    Completed: 1,
  });
  expect((await get("student", "careers?view=applications")).summary).toBeUndefined();
  const row = (await get("student", "careers?view=applications&filter=Completed")).items[0];
  expect(row.history).toHaveLength(8);
  expect(row.history[4].letter).toBe("https://example.org/offer");
  expect(row.resume).toBe(response.resume);
  expect(row.history[0].actor).toBeUndefined();
  expect(row.opening.company.email).toBeUndefined();
  await action("admin", opening, "close", 0).expect(200);
  await action("student2", opening, "apply", 1, response).expect(409);
  await action("admin", job, "close", 0).expect(200);
  await action("admin", id, "archive", 0).expect(200);
});
test("desk verifies identities and protects attendance from duplicate or unrelated scans", async () => {
  const post = (r, path, data = {}) => call(r, "post", "desk/" + path, data);
  const card = (await post("student", "card").expect(200)).body.data;
  await post("faculty", "verify", { token: card.token }).expect(200);
  await post("student", "checkin", { token: card.token }).expect(400);
  await post("faculty2", "issue", { course: c1, period: 16 }).expect(404);
  const e = await Enrollment.findOne({ student: users.student });
  const course = e.semester === 1 ? c1 : c5;
  const { token, slots, sessionId } = (
    await post("faculty", "issue", { course, period: 16 }).expect(200)
  ).body.data;
  expect(slots).toHaveLength(4);
  expect(Date.parse(slots[3].expires) - Date.parse(slots[0].starts)).toBe(120000);
  await post("student", "checkin", { token: slots[1].token }).expect(400);
  await post("faculty2", "close", { sessionId }).expect(200);
  await post("student", "checkin", { token }).expect(200);
  await post("student", "checkin", { token }).expect(409);
  await post("faculty", "verify", { token }).expect(400);
  await post("faculty", "close", { sessionId }).expect(200);
  await post("student", "checkin", { token }).expect(400);
  expect(await mongoose.model("ScanTicket").countDocuments({ sessionId })).toBe(0);
  await mongoose.model("ScanTicket").updateMany({}, { $set: { expires: new Date(0) } });
  await post("faculty", "verify", { token: card.token }).expect(400);
});
test("student ID controls validity, purpose, event capacity and single-use access", async () => {
  const post = (role, p, data) => call(role, "post", "desk/" + p, data);
  const save = (role, data) =>
    call(role, "patch", "desk/identity", {
      email: "student@college.test",
      roll: "STUDENT",
      start: "2020-01-01",
      end: "2099-12-31",
      revoked: false,
      ...data,
    });
  await save("student", {}).expect(403);
  await save("admin", { roll: "OTHER" }).expect(404);
  await save("admin", { photo: "data:image/svg+xml;base64,abcd" }).expect(400);
  const photo =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  await save("admin", {
    photo: photo.replace("42mNk+A8AAQUBAScY42Y", "42mP8/x8AAwMCAO+jRZk"),
  }).expect(400);
  await save("admin", { photo }).expect(200);
  const { serial } = await get("student", "desk/print");
  expect(serial).toMatch(/^[0-9A-F]{24}$/);
  await post("student", "printed", { serial }).expect(403);
  await post("admin", "printed", { serial }).expect(200);
  await save("admin", { photo }).expect(200);
  await post("admin", "printed", { serial }).expect(404);
  const issue = async (purpose, event) =>
    (await post("student", "card", { purpose, event }).expect(200)).body.data.token;
  const token = await issue("Entry");
  expect(token).toMatch(/^[\w-]{32}$/);
  await post("faculty", "verify", { token }).expect(403);
  const record = (await post("admin", "verify", { token }).expect(200)).body.data;
  expect(record).toMatchObject({
    purpose: "Entry",
    roll: "STUDENT",
    department: "Computing",
    photo,
    status: "Valid",
  });
  expect(record.email).toBeUndefined();
  await post("admin", "identity/event", { token }).expect(409);
  await post("admin", "identity/entry", { token }).expect(200);
  await post("admin", "identity/entry", { token }).expect(409);
  expect(
    (await get("admin", "audit?filter=desk")).items.some((x) => x.action === "campus-entry"),
  ).toBe(true);
  const library = await issue("Library");
  expect(
    (await post("admin", "verify", { token: library }).expect(200)).body.data.loans,
  ).toBeDefined();
  const Event = mongoose.model("CollegeEvent");
  const event = await Event.create({
    name: "Science fair",
    date: "2099-01-01",
    start: "12:00",
    venue: "Hall",
    capacity: 1,
    organizer: users.admin,
  });
  const registration = await issue("Event", event.id);
  await post("admin", "identity/event", { token: registration }).expect(200);
  expect((await Event.findById(event.id)).attendees.map(String)).toEqual([users.student]);
  await post("student2", "card", { purpose: "Event", event: event.id }).expect(409);
  await event.deleteOne();
  await save("admin", { revoked: true }).expect(200);
  await post("admin", "verify", { token: library }).expect(400);
  await post("student", "card", {}).expect(409);
  await save("admin", { end: "2020-01-02" }).expect(200);
  await post("student", "card", {}).expect(409);
  await save("admin", { photo: "" }).expect(200);
  expect((await get("student", "documents")).identity.photo).toBe("");
});
test("leave review is scoped and final, workload limits require management", async () => {
  const data = { start: "2099-01-01", end: "2099-01-02", reason: "Family event" };
  const row = (await call("student", "post", "desk/leave", data).expect(201)).body.data;
  await call("student", "post", "desk/leave", data).expect(409);
  expect((await get("student2", "desk?view=leave")).total).toBe(0);
  const review = (r) =>
    call(r, "patch", "desk/leave/" + row._id + "/review", { status: "Approved", note: "Reviewed" });
  await review("faculty").expect(403);
  await review("hod").expect(200);
  const report = await get("hod", "desk?view=leave&report=all&filter=Approved");
  expect(report.items[0].reason).toBeUndefined();
  expect(report.items[0].note).toBeUndefined();
  await call("student", "get", "desk?view=leave&report=all").expect(403);
  await review("admin").expect(409);
  const set = (r) => call(r, "post", "desk/capacity", { faculty: users.faculty, hours: 15 });
  await set("faculty").expect(403);
  await set("hod").expect(200);
  expect((await get("faculty", "desk?view=load")).items[0].hours).toBe(15);
  await call("student", "get", "desk?view=load").expect(403);
});
test("local trend estimates use enough observations and stay bounded", () => {
  expect(fitScores([0, 50, 80])).toBeNull();
  expect(fitScores([10, 20, 30, 40, 50])).toEqual({ n: 5, slope: 10, estimate: 60, error: 0 });
  expect(fitScores([0, 25, 50, 75, 100]).estimate).toBe(100);
});
test("support protects grievances, evaluation privacy and faculty scopes", async () => {
  const post = (r, path, data) => call(r, "post", "support/" + path, data);
  const data = {
    subject: "Study room",
    detail: "Provide a quiet study room",
    category: "Facilities",
  };
  const row = (await post("student", "cases", data).expect(201)).body.data;
  expect((await get("student2", "support?view=cases")).total).toBe(0);
  await call("hod", "get", "support?view=cases").expect(403);
  const review = (stage, version) =>
    call("admin", "patch", "support/cases/" + row._id + "/review", {
      stage,
      version,
      reply: "Request recorded",
    });
  await review("Resolved", 0).expect(409);
  await review("Reviewing", 0).expect(200);
  await review("Resolved", 0).expect(409);
  await review("Resolved", 1).expect(200);
  const course = (await get("student", "support?view=feedback")).items[0];
  const vote = { course: course._id, faculty: course.faculty, clarity: 4, support: 5 };
  await post("student", "feedback", { ...vote, course: c4 }).expect(404);
  await post("student", "feedback", vote).expect(201);
  await post("student", "feedback", vote).expect(409);
  const result = (await get("faculty", "support?view=feedback")).items.find(
    (c) => c._id === course._id,
  );
  expect(result.stage).toBe("Waiting");
  expect(result.clarity).toBeUndefined();
  await call("student", "get", "support?view=attendance").expect(403);
  expect((await get("admin", "support/summary")).cases.Resolved).toBe(1);
  expect((await get("hod", "support/summary")).cases).toBeUndefined();
  const report = await get("faculty", "support?view=attendance&report=all");
  expect(report.items.every((r) => r.percent < 75 && r.needed > 0)).toBe(true);
});
test("schedule generation requires a complete current preview", async () => {
  const plan = (r, body) => call(r, "post", "support/plan", body);
  const opts = { rooms: [{ name: "NEW HALL", capacity: 500, closed: [] }], periods: 2 };
  await plan("faculty", opts).expect(403);
  const template = {
    rooms: [{ name: "LAB", capacity: 42, closed: [1] }],
    days: [1, 2],
    windows: [{ start: "08:00", end: "09:30" }],
    dailyLimit: 3,
    periods: 1,
    version: null,
  };
  const save = (role, data) => call(role, "post", "support/plan/template", data);
  await save("faculty", template).expect(403);
  await save("hod", template).expect(200);
  await save("hod", template).expect(409);
  expect((await get("hod", "support/plan/template")).settings.rooms[0].capacity).toBe(42);
  expect(await get("super_admin", "support/plan/template")).toBeNull();
  expect(
    (await save("hod", { ...template, version: 0, periods: 2 }).expect(200)).body.data.version,
  ).toBe(1);
  await plan("hod", { ...opts, days: [1, 1] }).expect(400);
  await plan("hod", {
    ...opts,
    windows: [
      { start: "09:00", end: "11:00" },
      { start: "10:00", end: "12:00" },
    ],
  }).expect(400);
  const limited = { ...opts, rooms: [{ name: "Small Hall", capacity: 1, closed: [1] }] };
  const partial = (await plan("hod", limited).expect(200)).body.data;
  expect(partial.unplaced.some((reason) => reason.includes("seats"))).toBe(true);
  expect(partial.items.every((item) => item.day !== 1)).toBe(true);
  await plan("hod", { ...limited, confirm: partial.digest }).expect(409);
  const preview = (await plan("hod", opts).expect(200)).body.data;
  expect(preview.items.length).toBeGreaterThan(0);
  expect(preview.unplaced).toHaveLength(0);
  const publish = { ...opts, confirm: preview.digest };
  await plan("hod", { ...publish, rooms: ["OTHER"] }).expect(409);
  const future = { ...opts, effective: "2098-04-05" };
  const scheduled = (await plan("hod", future).expect(200)).body.data;
  const later = { ...future, confirm: scheduled.digest };
  const first = (await plan("hod", later).expect(200)).body.data;
  await call("hod", "post", "support/releases", {
    release: first.id,
    action: "cancel",
    reason: "Change schedule today",
  }).expect(200);
  const count = await Slot.countDocuments();
  await plan("hod", later).expect(200);
  await plan("hod", later).expect(200);
  await publishDue("2098-04-04");
  expect(await Slot.countDocuments()).toBe(count);
  await publishDue(future.effective);
  expect(await Slot.countDocuments()).toBe(count + preview.items.length);
  expect((await get("hod", "support/releases?filter=Blocked")).total).toBe(1);
  const release = (await get("hod", "support/releases?filter=Active")).items[0]._id;
  expect((await get("faculty", "inbox?filter=Timetable")).total).toBeGreaterThan(0);
  await plan("hod", publish).expect(409);
  const path = "support/releases";
  const act = (actor, action) =>
    call(actor, "post", path, { release, action, reason: "Correct synthetic room booking" });
  await call("faculty", "get", path).expect(403);
  await call("admin", "get", path).expect(403);
  expect(
    (await get("hod", path + "?size=10&sort=createdAt&order=desc&q=CS&filter=Active")).items[0]
      .entries.length,
  ).toBe(preview.items.length);
  await act("hod", "request").expect(200);
  await act("hod", "approve").expect(403);
  await act("admin", "approve").expect(403);
  const grant = await Duty.create({
    holder: users.admin,
    issuer: users.super_admin,
    duty: "registrar",
    reason: "Synthetic review",
    start: new Date(Date.now() - 1000),
    expiry: new Date(Date.now() + 60000),
  });
  expect((await get("admin", path)).items[0].status).toBe("Pending");
  const before = await Slot.countDocuments();
  await act("admin", "approve").expect(200);
  expect(await Slot.countDocuments()).toBe(before - preview.items.length);
  await act("admin", "approve").expect(404);
  expect((await get("hod", path)).items[0].kind).toBe("Reversed");
  const draft = (await plan("hod", { ...publish, draft: true }).expect(200)).body.data;
  const reviewDraft = (role, action) =>
    call(role, "post", path, { release: draft.id, action, reason: "Review weekly publication" });
  expect(await Slot.countDocuments()).toBe(before - preview.items.length);
  await reviewDraft("hod", "submit").expect(200);
  await reviewDraft("hod", "approve").expect(403);
  await reviewDraft("admin", "approve").expect(200);
  await reviewDraft("admin", "approve").expect(404);
  const published = (await get("hod", path + "?filter=Active")).items[0];
  const next = { release: published._id, id: published.entries[0].slot };
  const decide = (role, action) =>
    call(role, "post", path, { release: next.release, action, reason: "Test changed timetable" });
  await decide("hod", "request").expect(200);
  await Slot.updateOne({ _id: next.id }, { $inc: { __v: 1 } });
  await decide("admin", "approve").expect(409);
  expect(await Slot.countDocuments()).toBe(before);
  await decide("admin", "reject").expect(200);
  await grant.deleteOne();
});
test("attendance recovery counts only held sessions and stays scoped to assigned faculty", async () => {
  const { program, batch, department, section, semester } = await Enrollment.findOne({
    student: users.student,
  });
  const course = await Course.create({
    code: "TEST18",
    name: "Recovery test",
    faculty: users.faculty,
    credits: 2,
    program,
    batch,
    department,
    section,
    semester,
  });
  await mongoose.model("Attendance").insertMany(
    ["Present", "Absent", "Excused"].map((status, i) => ({
      course: course._id,
      student: users.student,
      status,
      date: "2026-05-14",
      period: i + 1,
      updatedBy: users.faculty,
    })),
  );
  const path = "support?view=attendance&q=TEST18";
  const rows = (await get("faculty", path)).items;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ percent: 50, needed: 2, present: 1, held: 2 });
  expect((await get("faculty2", path)).total).toBe(0);
  const input = {
    course: course.id,
    student: users.student,
    revision: 0,
    action: "Meeting",
    stage: "Monitoring",
    due: today(),
  };
  const record = (role, fields) => call(role, "post", "support/follow-up", { ...input, ...fields });
  await record("student").expect(403);
  await record("faculty2").expect(404);
  await record("faculty", { due: "2000-01-01" }).expect(400);
  await record("faculty").expect(200);
  await record("faculty").expect(409);
  expect((await get("hod", path + "&filter=Monitoring")).items[0]).toMatchObject({
    revision: 1,
    baseline: 50,
  });
  await record("hod", { stage: "Closed", revision: 1 }).expect(200);
  await mongoose.model("Attendance").insertMany(
    [4, 5].map((period) => ({
      course: course._id,
      student: users.student,
      status: "Present",
      date: "2026-05-14",
      period,
      updatedBy: users.faculty,
    })),
  );
  expect((await get("faculty", path)).total).toBe(0);
});
test("admissions status requires both contact and tracking code, with versioned decisions", async () => {
  const pub = (path, data) =>
    request(app)
      .post("/api/public/" + path)
      .set("Origin", config.CLIENT_ORIGIN)
      .send(data);
  const program = (await request(app).get("/api/public/programs").expect(200)).body.data[0]._id;
  const email = "applicant@example.org";
  const { tracking } = (
    await pub("apply", {
      program,
      email,
      name: "Test Applicant",
      statement: "I want to study computing.",
    }).expect(201)
  ).body.data;
  await pub("track", { tracking, email: "wrong@example.org" }).expect(404);
  await call("student", "get", "registry?view=admissions").expect(403);
  const item = (await get("admin", "registry?view=admissions")).items[0];
  expect(item.digest).toBeUndefined();
  const decide = (status, version) =>
    call("admin", "patch", "registry/admissions/" + item._id + "/review", {
      reply: "Please contact the office.",
      status,
      version,
    });
  await decide("Offered", 0).expect(409);
  await decide("Reviewing", 0).expect(200);
  const assess = (role, score, version) =>
    call(role, "patch", "registry/admissions/" + item._id + "/merit", {
      version,
      round: "Demo-1",
      score,
      reference: "Panel assessment",
    });
  await assess("student", 91, 1).expect(403);
  await assess("admin", 101, 1).expect(400);
  await assess("admin", 91.25, 1).expect(200);
  await assess("admin", 96, 1).expect(409);
  const ties = await Admission.insertMany(
    [91.25, 80].map((score, i) => ({
      name: "Ranked " + i,
      email: "rank" + i + "@college.test",
      program,
      subject: item.subject,
      status: "Reviewing",
      statement: "Private statement",
      digest: randomToken(),
      merit: { score, round: "DEMO-1" },
    })),
  );
  const merit = await get("admin", "registry?view=admissions&round=demo-1");
  expect(merit.items.map((r) => r.rank)).toEqual([1, 1, 3]);
  expect((await get("admin", "registry?view=admissions&round=demo-1&q=rank1")).items[0].rank).toBe(
    3,
  );
  await Admission.deleteMany({ _id: { $in: ties.map((r) => r._id) } });
  expect(merit.items[0]).toMatchObject({ rank: 1, merit: { score: 91.25 } });
  expect(merit.items[0].digest).toBeUndefined();
  expect(merit.items[0].assessments).toBeUndefined();
  await decide("Offered", 2).expect(200);
  await assess("admin", 95, 3).expect(409);
  const final = (await pub("track", { tracking, email }).expect(200)).body.data;
  expect(final.status).toBe("Offered");
  expect(final.statement).toBeUndefined();
  expect(final.merit).toBeUndefined();
});
test("certificate ownership, signed verification and revocation", async () => {
  const data = {
    subject: "Enrollment",
    description: "Student in good standing",
    email: "student@college.test",
  };
  await call("student", "post", "registry/certificates", data).expect(403);
  await call("admin", "post", "registry/certificates", data).expect(201);
  expect((await get("student2", "registry?view=certificates")).total).toBe(0);
  const row = (await get("student", "registry?view=certificates")).items[0];
  const verify = (code) =>
    request(app).post("/api/public/verify").set("Origin", config.CLIENT_ORIGIN).send({ code });
  expect((await verify(row.code).expect(200)).body.data.status).toBe("Valid");
  await verify("a" + row.code.slice(1)).expect(404);
  await call("admin", "patch", "registry/certificates/" + row._id + "/close", {}).expect(200);
  expect((await verify(row.code).expect(200)).body.data.status).toBe("Revoked");
});
test("scheme awards enforce limits and closure", async () => {
  const scheme = {
    subject: "Science award",
    description: "Open to science students",
    amount: 10000,
    deadline: "2099-01-01",
  };
  await call("student", "post", "registry/schemes", scheme).expect(403);
  const item = (await call("accountant", "post", "registry/schemes", scheme).expect(201)).body.data;
  const invoice = (
    await call("admin", "post", "fees", {
      email: "student@college.test",
      amount: 20000,
      title: "Course fee",
      due: "2099-01-01",
    }).expect(201)
  ).body.data;
  const apply = (amount) =>
    call("student", "post", "fees/" + invoice.id + "/request", {
      kind: "Scholarship",
      detail: scheme.subject,
      scheme: item._id,
      amount,
    });
  await apply(12000).expect(400);
  await call("admin", "patch", "registry/schemes/" + item._id + "/close", {}).expect(200);
  await apply(8000).expect(409);
});
const officePost = (role, path, data) => call(role, "post", "institution/" + path, data);
const officePatch = (role, path, version, data = {}) =>
  call(role, "patch", "institution/" + path, { version, ...data });
test("payroll protects drafts, separates confirmation and limits employee access", async () => {
  const pay = {
    email: "faculty@college.test",
    month: "2026-11",
    basic: 5000000,
    allowance: 250000,
    deduction: 100000,
  };
  await officePost("admin", "payroll", pay).expect(403);
  const { id } = (await officePost("accountant", "payroll", pay).expect(201)).body.data;
  await officePost("accountant", "payroll", pay).expect(409);
  expect((await get("faculty", "institution?view=payslips&filter=Draft")).total).toBe(0);
  const path = "payroll/" + id + "/";
  await officePatch("accountant", path + "release", 0).expect(403);
  await officePatch("super_admin", path + "release", 0).expect(200);
  expect((await get("faculty", "institution?view=payslips")).items[0].net).toBe(5150000);
  expect((await get("faculty2", "institution?view=payslips")).total).toBe(0);
  await officePatch("accountant", path + "paid", 1, { reference: "TEST123" }).expect(200);
  await officePatch("accountant", path + "paid", 1, { reference: "TEST123" }).expect(409);
  expect((await get("admin", "institution/report")).stats.payroll).toBeUndefined();
  await call("student", "get", "institution/report").expect(403);
});
test("staff leave, review scopes and asset custody", async () => {
  const dates = { start: "2099-02-01", end: "2099-02-05", reason: "Personal leave" };
  const row = (await officePost("faculty", "leave", dates).expect(201)).body.data;
  await officePost("faculty", "leave", dates).expect(409);
  const decision = { status: "Approved", decision: "Covered" };
  await officePatch("hod", "leave/" + row.id + "/decide", 0, decision).expect(200);
  const mine = (await officePost("hod", "leave", dates).expect(201)).body.data;
  await officePatch("hod", "leave/" + mine.id + "/decide", 0, decision).expect(403);
  const asset = (
    await officePost("admin", "assets", {
      tag: "LAB-1",
      name: "Projector",
      location: "Main hall",
      cost: 220000,
    }).expect(201)
  ).body.data;
  const a = "assets/" + asset.id + "/";
  await officePatch("admin", a + "assign", 0, { email: "faculty@college.test" }).expect(200);
  await officePatch("admin", a + "retire", 1).expect(409);
  await officePatch("admin", a + "return", 1).expect(200);
  await officePatch("admin", a + "service", 2).expect(200);
});
test("events enforce capacity and alumni publication requires moderation and consent", async () => {
  const event = (
    await officePost("admin", "events", {
      name: "Open day",
      venue: "Hall",
      date: "2099-03-12",
      start: "12:00",
      capacity: 1,
    }).expect(201)
  ).body.data;
  const path = "events/" + event.id + "/";
  await officePatch("student", path + "join", 0).expect(200);
  await call("student", "get", "institution/" + path + "roster").expect(403);
  expect(await get("admin", "institution/" + path + "roster")).toHaveLength(1);
  await officePatch("student2", path + "join", 1).expect(409);
  const list = await get("student2", "institution?view=events");
  expect(list.items[0].attendees).toBeUndefined();
  await officePatch("student", path + "withdraw", 1).expect(200);
  const row = (
    await officePost("student", "profile", {
      year: 2025,
      headline: "Engineer",
      bio: "Happy to mentor graduates",
    }).expect(201)
  ).body.data;
  expect((await get("student2", "institution?view=alumni")).total).toBe(0);
  const profile = "profile/" + row.id + "/";
  await officePatch("admin", profile + "moderate", 0, { status: "Published" }).expect(200);
  const published = (await get("student2", "institution?view=alumni")).items[0];
  expect(published.member).toBeUndefined();
  await officePatch("student2", profile + "hide", 1).expect(403);
  await officePatch("student", profile + "hide", 1).expect(200);
  expect((await get("student2", "institution?view=alumni")).total).toBe(0);
});
test("private reminders support scoped read state and a separate daily opt-in", async () => {
  const day = today();
  await call("admin", "post", "fees", {
    email: "student@college.test",
    amount: 20000,
    title: "Private reminder",
    due: day,
  }).expect(201);
  const path = "inbox?q=Private%20reminder&filter=Unread";
  const row = (await get("student", path)).items[0];
  expect(row.kind).toBe("Fees");
  expect((await get("student2", path)).total).toBe(0);
  const mark = (role, read) => call(role, "post", "inbox/read", { keys: [row._id], read });
  await mark("student2", true).expect(404);
  await mark("student", true).expect(200);
  expect((await get("student", path)).total).toBe(0);
  await mark("student", false).expect(200);
  const settings = { ...config, MAIL_FROM: "alerts@college.test", RESEND_API_KEY: "mock" };
  const enabled = createApp(settings);
  await request(enabled)
    .post("/api/notifications")
    .auth(tokens.student, { type: "bearer" })
    .set("Origin", config.CLIENT_ORIGIN)
    .send({ enabled: false, digest: true })
    .expect(200);
  const sent = [],
    send = async (_, opts) => {
      sent.push(opts.body);
      return { ok: true };
    };
  const run = () => dispatchReminders(settings, send, new Date(day + "T10:00:00+05:30"));
  await Promise.all([run(), run()]);
  await run();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("/inbox");
  expect(sent[0]).not.toContain("Private reminder");
  await call("student", "post", "notifications", { enabled: false, digest: false }).expect(200);
});
test("approved leave, scoped cover and lecture completion", async () => {
  const date = "2099-02-02",
    path = "lectures?date=" + date;
  const period = { course: c1, day: 1, start: "17:00", end: "18:00", room: "R55" };
  const slot = (await call("hod", "post", "timetable", period).expect(201)).body.data.id;
  expect((await get("hod", "support/releases?q=CS101")).items[0].kind).toBe("Added");
  await call("student", "get", path).expect(403);
  expect((await get("faculty", path + "&filter=Uncovered&q=R55")).total).toBe(1);
  const cover = { slot, date, period: 3, version: null, email: "faculty2@college.test" };
  await call("faculty", "post", "lectures/cover", cover).expect(403);
  await call("hod", "post", "lectures/cover", cover).expect(200);
  await call("hod", "post", "lectures/cover", cover).expect(409);
  expect((await get("faculty2", path + "&filter=Covered")).items[0].code).toBe("CS101");
  await call("hod", "delete", "timetable/" + slot, { version: 0 }).expect(409);
  await call("hod", "post", "timetable", { ...period, course: c4, room: "R56" }).expect(409);
  const done = { slot, date, version: 0, topic: "Data structures" };
  await call("faculty", "post", "lectures/complete", done).expect(403);
  await call("faculty2", "post", "lectures/complete", done).expect(409);
  await call("hod", "post", "lectures/cover", { ...cover, email: null, version: 0 }).expect(200);
  const past = { ...done, date: "2025-02-03", version: null, period: 16 };
  await call("faculty", "post", "lectures/complete", past).expect(409);
  await Slot.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(slot) },
    { $set: { createdAt: new Date("2025-01-01"), updatedAt: new Date("2025-01-01") } },
  );
  await call("faculty2", "post", "lectures/complete", past).expect(403);
  await call("faculty", "post", "lectures/complete", past).expect(200);
  await call("faculty", "post", "lectures/complete", past).expect(409);
  await call("hod", "delete", "timetable/" + slot, { version: 0 }).expect(200);
  const saved = await get("hod", "lectures?date=" + past.date + "&report=all&filter=Completed");
  expect(saved.report[0].topic).toBe(past.topic);
  expect(saved.unmarked).toBe(1);
  const yesterday = new Date(Date.parse(today()) - 86400000).toISOString().slice(0, 10);
  const overdue = await Lecture.create({
    slot: new mongoose.Types.ObjectId(),
    course: c1,
    department: (await Course.findById(c1)).department,
    teacher: users.faculty,
    instructor: users.faculty2,
    updatedBy: users.hod,
    date: yesterday,
    period: 16,
    code: "ALERT101",
    start: "08:00",
    end: "09:00",
  });
  const alerts = async (role) => (await get(role, "inbox?filter=Attendance&q=ALERT101")).total;
  expect(await alerts("hod")).toBe(1);
  expect(await alerts("faculty2")).toBe(1);
  expect(await alerts("faculty")).toBe(0);
  expect(await alerts("student")).toBe(0);
  const record = await Attendance.create({
    course: c1,
    date: yesterday,
    period: 16,
    student: users.student,
    status: "Absent",
    updatedBy: users.faculty2,
  });
  expect(await alerts("hod")).toBe(0);
  await record.deleteOne();
  await overdue.deleteOne();
  expect(saved.completed).toBe(1);
});
test("receipt reversals require a second reviewer, preserve history and reconcile aging", async () => {
  const invoice = {
    title: "Adjustment test",
    email: "student@college.test",
    amount: 15001,
    due: new Date(Date.parse(today()) - 31 * 86400000).toISOString().slice(0, 10),
  };
  const { id } = (await call("accountant", "post", "fees", invoice).expect(201)).body.data;
  const path = "fees/" + id;
  const read = async (role = "accountant") =>
    (await get(role, "fees?q=Adjustment%20test")).items[0];
  const post = (role, action, data) => call(role, "post", path + "/" + action, data);
  await post("accountant", "payments", {
    amount: 15001,
    reference: "ADJ-100",
    method: "UPI",
  }).expect(201);
  const payment = (await read()).payments[0]._id;
  const request = (role, amount) =>
    post(role, "reversals", {
      payment,
      amount,
      reason: "Duplicate bank entry",
      kind: amount === 5000 ? "Refund" : "Correction",
    });
  const review = (role, reversal, approve) =>
    post(role, "reversal-review", { reversal, approve, decision: "Checked bank records" });
  await request("student", 100).expect(403);
  await request("admin", 15002).expect(409);
  await request("admin", 5000).expect(201);
  await request("accountant", 100).expect(409);
  const first = (await read()).reversals[0]._id;
  expect((await read("student")).reversals).toHaveLength(0);
  await review("admin", first, true).expect(403);
  await review("accountant", first, true).expect(403);
  await review("super_admin", first, false).expect(201);
  expect((await read()).paid).toBe(15001);
  await request("accountant", 5000).expect(201);
  const pending = (await get("admin", "fees?filter=Reversals")).items[0].reversals[1]._id;
  await review("admin", pending, true).expect(201);
  await review("admin", pending, true).expect(409);
  expect((await read("student")).reversals[0].reason).toBeUndefined();
  expect((await read()).paid).toBe(10001);
  await request("accountant", 10002).expect(409);
  await request("accountant", 10001).expect(201);
  await review("admin", (await read()).reversals[2]._id, true).expect(201);
  await call("admin", "delete", path, {}).expect(409);
  const report = await get("admin", "fees/report");
  const month = report.receipts.find((r) => r._id === today().slice(0, 7));
  expect(month.reversed).toBe(15001);
  expect(report.totals).toMatchObject({ refunds: 5000, corrections: 10001 });
  expect(report.methods.find((r) => r._id === "UPI")).toMatchObject({
    gross: 15001,
    reversed: 15001,
    refunds: 5000,
    collected: 0,
  });
  expect(report.departments.some((r) => r._id === "Computing")).toBe(true);
  for (const rows of [report.daily, report.receipts, report.methods, report.departments])
    expect(rows.reduce((n, r) => n + r.collected, 0)).toBe(report.totals.collected);
  expect(report.totals.billed).toBe(
    report.totals.outstanding + report.totals.scholarships + report.totals.collected,
  );
  expect(month.collected).toBe(month.gross - 15001);
  expect(report.aging.find((r) => r._id === "31–60 days").outstanding).toBeGreaterThanOrEqual(
    15001,
  );
  expect(report.aging.reduce((sum, r) => sum + r.outstanding, 0)).toBe(
    report.invoices.reduce((sum, r) => sum + r.outstanding, 0),
  );
});
test("office can revoke student access but cannot target super admins", async () => {
  const revoke = (id) => call("admin", "post", "users/" + id + "/revoke", {});
  await revoke(users.super_admin).expect(404);
  await revoke(users.student2).expect(200);
  await call("student2", "get", "profile").expect(401);
});

test("setup derives existing records, protects updates and requires review", async () => {
  await call("student", "get", "setup").expect(403);
  await call("hod", "patch", "setup", {}).expect(403);
  const state = await get("admin", "setup");
  expect(state.done).toMatchObject({
    courses: true,
    students: true,
    departments: true,
    profile: false,
  });
  const save = (revision, change) => call("admin", "patch", "setup", { revision, change });
  await save(0, { action: "launch" }).expect(409);
  await save(0, { action: "skip", step: "programs", skip: true }).expect(400);
  const profile = { action: "profile", name: "Sample college", code: "SC" };
  await save(0, profile).expect(200);
  await save(0, profile).expect(409);
  const lines = [{ label: "Tuition", amount: 10000 }];
  await save(1, { action: "fees", lines: [] }).expect(400);
  await save(1, { action: "fees", lines }).expect(200);
  expect(await get("accountant", "setup/fees")).toEqual(lines);
  await call("student", "get", "setup/fees").expect(403);
  const Term = mongoose.model("AcademicTerm");
  if (!(await Term.exists({})))
    await Term.create({ name: "Setup term", start: "2027-01-01", end: "2027-06-01" });
  let current = await get("super_admin", "setup");
  for (const step of ["timetable", "fees"])
    if (!current.done[step])
      current = (await save(current.revision, { action: "skip", step, skip: true }).expect(200))
        .body.data;
  await save(current.revision, { action: "review" }).expect(200);
  await save(current.revision + 1, { action: "launch" }).expect(200);
  expect((await get("admin", "setup")).done.launch).toBe(true);
  await save(current.revision + 2, { action: "launch" }).expect(409);
});

test("branding is public, policy writes are privileged and grade snapshots survive changes", async () => {
  const path = "settings/institution";
  await call("admin", "get", path).expect(403);
  const { revision, profile, rules, providers } = await get("super_admin", path);
  expect(providers).toHaveLength(2);
  expect(providers.every((p) => !p.enabled)).toBe(true);
  const change = {
    revision,
    profile: { ...profile, name: "Example University", code: "EX", email: "help@example.org" },
  };
  await call("admin", "patch", path, change).expect(403);
  await call("super_admin", "patch", path, {
    ...change,
    profile: { ...change.profile, website: "javascript:alert(1)" },
  }).expect(400);
  await call("super_admin", "patch", path, {
    ...change,
    profile: { ...profile, logo: "data:image/png;base64,iVBORw0KGgoAAAA" },
  }).expect(400);
  await call("super_admin", "patch", path, change).expect(200);
  await call("super_admin", "patch", path, change).expect(409);
  const pub = (await request(app).get("/api/public/branding").expect(200)).body.data;
  expect(pub.name).toBe("Example University");
  expect(pub.rules).toBeUndefined();
  const { version, ...base } = rules;
  expect(version).toBe(0);
  const publish = (role, v, data) =>
    call(role, "post", "settings/rules", { version: v, rules: data });
  await publish("faculty", 0, base).expect(403);
  await publish("super_admin", 0, { ...base, internal: 50 }).expect(400);
  const e = await Enrollment.findOne({ student: users.student });
  const { program, department, semester, batch, section } = e;
  const course = await Course.create({
    program,
    department,
    semester,
    batch,
    section,
    faculty: users.faculty,
    credits: 2,
    name: "Versions",
    code: "V33",
  });
  const before = await get("student", "marks/mine");
  const next = {
    ...base,
    internal: 50,
    external: 50,
    attendanceMinimum: 83,
    holidays: [today()],
    bands: [
      [60, "A", 10],
      [0, "F", 0],
    ],
  };
  await publish("super_admin", 0, { ...next, teachingDates: [today()] }).expect(400);
  const extra = "2025-01-05";
  await publish("super_admin", 0, {
    ...next,
    workingDays: [1, 2, 3, 4, 5],
    teachingDates: [extra],
    requirePlanReview: true,
  }).expect(201);
  await call("faculty", "post", "attendance", {
    course: course.id,
    date: extra,
    period: 1,
    rows: [{ student: users.student, status: "Present", version: null }],
  }).expect(200);
  await call("faculty", "post", "attendance", {
    course: course.id,
    date: "2025-01-12",
    period: 1,
    rows: [{ student: users.student, status: "Present", version: null }],
  }).expect(400);
  const opts = { rooms: ["Hall"], periods: 1 };
  expect(
    (await call("hod", "post", "support/plan", opts).expect(200)).body.data.reviewRequired,
  ).toBe(true);
  await call("hod", "post", "support/plan", { ...opts, confirm: "0".repeat(64) }).expect(409);
  await publish("super_admin", 0, next).expect(409);
  expect((await get("student", "attendance/mine")).policy.attendanceMinimum).toBe(83);
  expect((await get("student", "marks/mine")).policy.attendanceMinimum).toBe(83);
  await call("faculty", "post", "attendance", {
    course: course.id,
    date: today(),
    period: 1,
    rows: [{ student: users.student, status: "Present", version: null }],
  }).expect(400);
  expect((await get("student", "marks/mine")).items).toEqual(before.items);
  const write = (n) =>
    call("faculty", "post", "marks", {
      course: course.id,
      rows: [{ student: users.student, internal: n, external: 10, version: null }],
    });
  await write(51).expect(400);
  await write(45).expect(200);
  await publish("super_admin", 1, base).expect(201);
  const report = await get("student", "marks/mine");
  expect(report.items.find((r) => r.code === "V33")).toMatchObject({
    letter: "F",
    total: 55,
    scale: { version: 1 },
  });
  expect((await get("faculty", "marks?course=" + course.id)).policy.internal).toBe(50);
});

test("finance intake needs an explicit live duty and retries preserve identity and billing", async () => {
  const program = await Program.findOne({ code: "BT" });
  const post = (who, path, data) => call(who, "post", "university/" + path, data);
  const reason = "Authorised registration desk";
  const grant = {
    email: "accountant@college.test",
    department: String(program.department),
    duty: "finance_enrolment",
    days: 2,
    reason,
  };
  const offer = await Admission.create({
    name: "Test New",
    email: "intake@college.test",
    program: program._id,
    subject: "Computing",
    status: "Offered",
    statement: "Test only",
    digest: randomToken(),
  });
  const plan = await FeePlan.create({
    title: "First tuition",
    semester: 1,
    program: program._id,
    batch: 2030,
    dates: ["2030-07-01"],
    lines: [{ label: "Tuition", amount: 12345 }],
    author: users.admin,
  });
  const intake = (
    await post("super_admin", "capacity", { plan: plan.id, capacity: 1, section: "N" }).expect(200)
  ).body.data.id;
  const data = {
    offer: offer.id,
    intake,
    rollNumber: "N001",
    evidence: "Verified offer acceptance",
  };
  const direct = {
    intake,
    name: "Walk In",
    email: "Walk-In@college.test",
    statement: "Applying in person at finance",
    evidence: "Signed form WA123",
  };
  const apply = () => post("accountant", "walk-in", direct);
  await apply().expect(403);
  const submit = () => post("accountant", "enrol", data);
  await submit().expect(403);
  await post("admin", "grant", grant).expect(403);
  const issued = (await post("super_admin", "grant", grant).expect(200)).body.data.id;
  expect((await get("accountant", "university")).offers.some((o) => o._id === offer.id)).toBe(true);
  const extra = (
    await post("super_admin", "capacity", { plan: plan.id, capacity: 1, section: "W" }).expect(200)
  ).body.data.id;
  direct.intake = extra;
  await post("admin", "walk-in", direct).expect(403);
  const { id: walkId, tracking } = (await apply().expect(201)).body.data;
  await apply().expect(409);
  expect(await User.exists({ email: direct.email.toLowerCase() })).toBeNull();
  const review = (version, status) =>
    call("admin", "patch", "registry/admissions/" + walkId + "/review", {
      version,
      status,
      reply: "Verified signed walk-in form",
    });
  await review(0, "Offered").expect(409);
  await review(0, "Reviewing").expect(200);
  await review(1, "Offered").expect(200);
  const tracked = (
    await request(app)
      .post("/api/public/track")
      .set("Origin", config.CLIENT_ORIGIN)
      .send({ email: direct.email, tracking })
      .expect(200)
  ).body.data;
  expect(tracked.status).toBe("Offered");
  expect(tracked.walkIn).toBeUndefined();
  const convert = (intake) =>
    post("accountant", "enrol", { ...data, intake, offer: walkId, rollNumber: "W001" });
  await convert(intake).expect(409);
  await convert(extra).expect(409);
  const path = "registry/admissions/" + walkId;
  await call("student", "get", path + "/options").expect(403);
  const rival = await Admission.create({
    name: "In, Walk",
    email: "rival@college.test",
    program: program._id,
    subject: "Computing",
    status: "Offered",
    statement: "Other candidate",
    digest: randomToken(),
  });
  const choices = (await call("admin", "get", path + "/options").expect(200)).body.data;
  expect(choices.intakes.map((i) => i._id)).toEqual([extra]);
  expect(choices.candidates.map((i) => i._id)).toContain(rival.id);
  const issue = (version, application = path) =>
    call("admin", "post", application + "/offer", {
      version,
      intake: extra,
      through: "2099-01-01",
      terms: "Bring verified originals.",
      review: "Confidential staff note",
    });
  const track = async () =>
    (
      await request(app)
        .post("/api/public/track")
        .set("Origin", config.CLIENT_ORIGIN)
        .send({ email: direct.email, tracking })
        .expect(200)
    ).body.data.offer;
  const respond = (reference, accept, email = direct.email) =>
    request(app)
      .post("/api/public/offer")
      .set("Origin", config.CLIENT_ORIGIN)
      .send({ email, tracking, reference, accept });
  const other = await Admission.create({
    name: "Third applicant",
    email: "third@college.test",
    program: program._id,
    subject: "Computing",
    status: "Offered",
    statement: "Separate application",
    digest: randomToken(),
  });
  const race = await Promise.all(
    [rival, other].map((candidate) => issue(0, "registry/admissions/" + candidate.id)),
  );
  expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = [rival, other][race.findIndex((r) => r.status === 200)];
  await Admission.updateOne({ _id: winner._id }, { $set: { "offer.expires": new Date(0) } });
  await issue(2).expect(200);
  await issue(0, "registry/admissions/" + (winner === rival ? other : rival).id).expect(409);
  expect((await get("accountant", "university")).offers.some((o) => o._id === walkId)).toBe(false);
  const first = await track();
  expect(first.state).toBe("Reserved");
  expect(first.review).toBeUndefined();
  await convert(extra).expect(409);
  await respond(first.reference, true, "other@college.test").expect(409);
  await respond(first.reference, false).expect(200);
  await issue(4).expect(200);
  await respond(first.reference, true).expect(409);
  const current = await track();
  await respond(current.reference, true).expect(200);
  await respond(current.reference, false).expect(409);
  expect((await get("accountant", "university")).offers.some((o) => o._id === walkId)).toBe(true);
  const converted = (await convert(extra).expect(200)).body.data;
  expect((await track()).state).toBe("Enrolled");
  expect((await convert(extra).expect(200)).body.data.erpNumber).toBe(converted.erpNumber);
  expect(await Invoice.countDocuments({ student: converted.student })).toBe(1);
  const results = await Promise.all([submit().expect(200), submit().expect(200)]);
  const [a, b] = results.map((r) => r.body.data);
  expect(a.erpNumber).toMatch(/^SID-/);
  expect(a.erpNumber).toBe(b.erpNumber);
  expect(a.invoice).toBe(b.invoice);
  expect([a, b].filter((r) => r.temporaryPassword)).toHaveLength(1);
  expect(await Invoice.countDocuments({ student: a.student, amount: 12345 })).toBe(1);
  const saved = await Enrollment.findOne({ student: a.student });
  saved.rollNumber = "N002";
  await saved.save();
  expect(saved.previousRolls).toContain("N001");
  expect(saved.erpNumber).toBe(a.erpNumber);
  await post("super_admin", "revoke", { grant: issued, reason }).expect(200);
  await submit().expect(403);
  const acting = (
    await post("super_admin", "grant", {
      ...grant,
      email: "faculty@college.test",
      duty: "acting_hod",
    }).expect(200)
  ).body.data.id;
  expect(await Duty.exists({ _id: acting })).toBeTruthy();
  await Duty.updateOne({ _id: acting }, { expiry: new Date(0) });
  await call("faculty", "post", "attendance/override", {
    course: c1,
    date: "2020-05-04",
    period: 15,
    reason,
    rows: [{ student: users.student, status: "Absent", version: 2 }],
  }).expect(403);
}, 15000);

test("document corrections, approval, issue and revocation preserve ownership and history", async () => {
  const path = "registry/requests";
  const note = "Verified synthetic request";
  const { id } = (await call("student", "post", path, { subject: "Bonafide", note }).expect(201))
    .body.data;
  const update = (role, status, version) =>
    call(role, "patch", path + "/" + id, { status, note, version });
  await update("student", "Approved", 0).expect(403);
  await update("admin", "Issued", 0).expect(409);
  await update("admin", "Reviewing", 0).expect(200);
  await update("admin", "Correction requested", 1).expect(200);
  await update("student", "Submitted", 2).expect(200);
  await update("admin", "Reviewing", 3).expect(200);
  await update("admin", "Approved", 4).expect(200);
  await update("admin", "Issued", 5).expect(200);
  const cert = (await get("student", "registry?view=certificates&q=Bonafide")).items[0];
  expect(cert.status).toBe("Valid");
  await update("admin", "Revoked", 6).expect(200);
  expect((await get("student", path)).items[0].history).toHaveLength(8);
  expect((await get("student", "registry?view=certificates&q=Bonafide")).items[0].status).toBe(
    "Revoked",
  );
});
test("timetable filters intersect authorised courses", async () => {
  const a = await get("student", "timetable?section=B");
  expect(a.items.every((s) => s.group.endsWith(" · B"))).toBe(true);
  expect((await get("faculty", "timetable?batch=1900")).total).toBe(0);
  await call("faculty", "get", "timetable?semester=17").expect(400);
});

test("legacy number migration previews and reapplies safely", async () => {
  const row = await Enrollment.findOne({ student: users.student });
  await Enrollment.collection.updateOne({ _id: row._id }, { $unset: { erpNumber: "" } });
  expect(await reviewNumbers()).toMatchObject({ missing: 1, saved: 0, review: [] });
  expect((await reviewNumbers({ apply: true })).saved).toBe(1);
  expect((await Enrollment.findById(row._id)).erpNumber).toBe(row.erpNumber);
  expect((await reviewNumbers({ apply: true })).saved).toBe(0);
});

test("department grants and institution mandates never disclose student corrections to apex roles", async () => {
  const department = (await Department.findOne({ code: "CS" })).id;
  const other = (await Department.create({ code: "LEAD", name: "Leadership test" })).id;
  const grant = async (duty, email, scope) => {
    const result = await call("super_admin", "post", "university/grant", {
      duty,
      email,
      department: scope,
      reason: "Synthetic mandate",
      days: 5,
    }).expect(200);
    return result.body.data.id;
  };
  const read = (user, grant) => call(user, "post", "university/oversight", { grant });
  const dean = await grant("dean", "faculty@college.test", department);
  const separate = await grant("dean", "faculty@college.test", other);
  const records = (await read("faculty", dean).expect(200)).body.data.entries;
  expect(records.length).toBeGreaterThan(0);
  expect(records[0].changes).toBeUndefined();
  expect(records[0].reason).toBeUndefined();
  expect((await read("faculty", separate).expect(200)).body.data.total).toBe(0);
  expect(
    Object.fromEntries((await read("faculty", separate)).body.data.metrics)["Current enrolments"],
  ).toBe(0);
  expect(
    Object.fromEntries((await read("faculty", dean)).body.data.metrics)["Course offerings"],
  ).toBeGreaterThan(0);
  await read("faculty2", dean).expect(403);
  await read("student", dean).expect(403);
  const designate = (role, grant, revision) =>
    call(role, "post", "university/apex", { grant, revision, reason: "Council appointment" });
  await designate("super_admin", dean, 0).expect(409);
  for (const duty of ["registrar", "vice_chancellor", "chancellor"]) {
    const key = await grant(duty, "admin@college.test");
    const report = (await read("admin", key).expect(200)).body.data;
    expect(report.total).toBeGreaterThan(0);
    expect(report.entries.length > 0).toBe(duty === "registrar");
    if (duty === "registrar") continue;
    const revision = duty === "vice_chancellor" ? 0 : 1;
    await designate("admin", key, revision).expect(403);
    await designate("super_admin", key, revision).expect(200);
    await designate("super_admin", null, revision).expect(409);
    expect((await get("super_admin", "university")).apex.grant).toBe(key);
    expect(
      (await get("admin", "university/mandates")).filter((g) => g.apex).map((g) => g.id),
    ).toEqual([key]);
    if (duty === "chancellor") {
      const second = await User.create({
        role: "admin",
        name: "Second registrar",
        email: "second-office@college.test",
        passwordHash: "unusable",
        mustChangePassword: false,
      });
      tokens.second = (await issue({ cookie: () => {} }, second, config)).accessToken;
      const mandate = await grant("registrar", second.email);
      const withdraw = (role, mandate, grant) =>
        call(role, "post", "university/withdraw", {
          mandate,
          grant,
          reason: "School reorganisation",
        });
      await withdraw("admin", key, dean).expect(403);
      const own = (await get("admin", "university/mandates")).find((g) => g.name === "registrar");
      const self = (await withdraw("admin", own.id, separate).expect(200)).body.data.id;
      const resolve = (request, approve = true) =>
        call("admin", "post", "university/resolve-withdrawal", {
          mandate: key,
          request,
          approve,
          reason: "Council review completed",
        });
      await resolve(self).expect(403);
      const requestId = (await withdraw("second", mandate, dean).expect(200)).body.data.id;
      await withdraw("second", mandate, dean).expect(409);
      const queue = (
        await call("admin", "post", "university/withdrawals", { mandate: key }).expect(200)
      ).body.data;
      expect(queue.rows.find((r) => r._id === requestId).canReview).toBe(true);
      await resolve(requestId, false).expect(200);
      await read("faculty", dean).expect(200);
      const retry = (await withdraw("second", mandate, dean).expect(200)).body.data.id;
      await resolve(retry).expect(200);
      await resolve(retry).expect(409);
      await read("faculty", dean).expect(403);
      expect(
        await Audit.countDocuments({
          resource: "university",
          action: "resolve-withdrawal",
          target: retry,
        }),
      ).toBe(1);
      await call("super_admin", "post", "university/revoke", {
        grant: key,
        reason: "Term completed",
      }).expect(200);
      expect((await get("super_admin", "university")).apex.grant).toBeNull();
      expect((await get("admin", "university/mandates")).some((g) => g.apex)).toBe(false);
      await designate("super_admin", key, 2).expect(409);
    }
  }
});

test("HOD transfers preserve prior rosters and serialize the last seat", async () => {
  const program = await Program.findOne({ code: "BT" });
  const cohort = { program: program._id, department: program.department, batch: 2033, semester: 1 };
  const usersInClass = [];
  for (const rollNumber of ["SHIFT1", "SHIFT2"]) {
    const student = await User.create({
      role: "student",
      name: rollNumber,
      email: rollNumber + "@college.test",
      department: program.department,
      passwordHash: "unused",
    });
    usersInClass.push(
      await Enrollment.create({ ...cohort, student: student._id, section: "X", rollNumber }),
    );
  }
  const courses = [];
  for (const section of ["X", "Y"])
    courses.push(
      await Course.create({
        ...cohort,
        section,
        code: "LAB",
        name: "Lab",
        faculty: users.faculty,
        credits: 2,
      }),
    );
  const plan = await FeePlan.create({
    ...{ program: program._id, batch: 2033, semester: 1 },
    title: "Shift",
    author: users.admin,
    dates: ["2033-01-01"],
    lines: [{ label: "Tuition", amount: 10 }],
  });
  await Intake.create({ plan: plan._id, issuer: users.super_admin, capacity: 1, section: "Y" });
  const prior = { course: courses[0].id, date: "2020-04-06", period: 1 };
  await call("faculty", "post", "attendance", {
    ...prior,
    rows: [{ student: String(usersInClass[0].student), version: null, status: "Present" }],
  }).expect(200);
  const data = usersInClass.map((r) => ({
    enrollment: r.id,
    section: "Y",
    effective: today(),
    reason: "Approved lab reassignment",
  }));
  const send = (body, role = "hod") => call(role, "post", "university/transfer", body);
  await send(data[0], "faculty").expect(403);
  await send({ ...data[0], effective: prior.date }).expect(400);
  const previews = await Promise.all(data.map(async (d) => (await send(d).expect(200)).body.data));
  expect(previews[0].impact.attendance).toBe(1);
  expect(previews[0].blockers).toEqual([]);
  await send({ ...data[0], reason: "Different reason", confirm: previews[0].digest }).expect(409);
  const results = await Promise.all(
    data.map((d, i) => send({ ...d, confirm: previews[i].digest })),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = usersInClass[results.findIndex((r) => r.status === 200)];
  const updated = await Enrollment.findById(winner.id).select("+sectionHistory");
  expect(updated.erpNumber).toBe(winner.erpNumber);
  expect(updated.sectionHistory).toHaveLength(1);
  await call("admin", "patch", "enrollments/" + winner.id, {
    student: String(winner.student),
    program: program.id,
    batch: 2033,
    semester: 1,
    section: "X",
    rollNumber: winner.rollNumber,
  }).expect(409);
  const roster = async (i, date) =>
    get("faculty", "attendance?course=" + courses[i].id + "&date=" + date + "&period=1");
  expect((await roster(0, prior.date)).total).toBe(2);
  expect((await roster(1, prior.date)).total).toBe(0);
  expect((await roster(0, today())).total).toBe(1);
  expect((await roster(1, today())).items[0]._id).toBe(String(winner.student));
});

test("scheduled transfers reserve seats, cancel, recheck authority and apply once", async () => {
  const program = await Program.findOne({ code: "BT" });
  const cohort = { program: program._id, department: program.department, batch: 2035, semester: 1 };
  const people = [];
  for (const rollNumber of ["FUT01", "FUT02"]) {
    const person = await User.create({
      role: "student",
      name: rollNumber,
      email: rollNumber + "@college.test",
      department: program.department,
      passwordHash: "unused",
    });
    people.push(
      await Enrollment.create({ ...cohort, student: person._id, section: "A", rollNumber }),
    );
  }
  for (const section of ["A", "B"])
    await Course.create({
      ...cohort,
      section,
      code: "ART",
      name: "Drawing",
      faculty: users.faculty,
      credits: 2,
    });
  const plan = await FeePlan.create({
    program: program._id,
    batch: 2035,
    semester: 1,
    title: "Intake",
    author: users.admin,
    dates: ["2035-01-01"],
    lines: [{ label: "Tuition", amount: 20 }],
  });
  await Intake.create({ plan: plan._id, section: "B", capacity: 1, issuer: users.super_admin });
  const effective = new Date(Date.parse(today()) + 7 * 86400000).toISOString().slice(0, 10);
  const request = {
    enrollment: people[0].id,
    section: "B",
    effective,
    reason: "Approved future move",
  };
  const post = (data) => call("hod", "post", "university/transfer", data);
  const schedule = async () => {
    const preview = (await post(request).expect(200)).body.data;
    return (await post({ ...request, confirm: preview.digest }).expect(200)).body.data.id;
  };
  const first = await schedule();
  const person = await User.findById(people[0].student).select("+credentialVersion");
  person.mustChangePassword = false;
  await person.save();
  tokens.transferee = (await issue({ cookie: () => {} }, person, config)).accessToken;
  expect((await get("transferee", "profile")).enrollment.transfer).toEqual({
    section: "B",
    effective,
  });
  expect((await get("transferee", "timetable")).transfer).toEqual({ section: "B", effective });
  const key = "inbox?filter=Transfer";
  expect((await get("transferee", key)).total).toBe(1);
  const notifications = await get("faculty", key);
  const scheduledNotice = notifications.items.find((r) => r.title.includes("Scheduled"));
  expect(scheduledNotice).toBeDefined();
  expect(JSON.stringify(notifications)).not.toContain(request.reason);
  expect((await get("faculty2", key)).total).toBe(0);
  expect((await get("student", key)).total).toBe(0);
  await call("faculty", "post", "inbox/read", {
    keys: [scheduledNotice._id],
    read: true,
  }).expect(200);
  await post(request).expect(409);
  expect(
    (await post({ ...request, enrollment: people[1].id }).expect(200)).body.data.blockers,
  ).toContain("Destination is full.");
  const cancel = (role) =>
    call(role, "post", "university/cancel-transfer", {
      move: first,
      reason: "Student changed plans",
    });
  await cancel("faculty").expect(403);
  await cancel("hod").expect(200);
  await cancel("hod").expect(409);
  expect(
    (await get("faculty", key)).items.some((r) => r.title.includes("Cancelled") && !r.read),
  ).toBe(true);
  const second = await schedule();
  await SectionMove.updateOne({ _id: second }, { author: users.faculty, effective: today() });
  // A due transfer forces the full transactional checks even on a fees read.
  await get("student", "fees");
  expect((await SectionMove.findById(second)).status).toBe("Blocked");
  const third = await schedule();
  await applyDue(today());
  expect((await Enrollment.findById(people[0].id)).section).toBe("A");
  await Promise.all([applyDue(effective), applyDue(effective)]);
  const moved = await Enrollment.findById(people[0].id).select("+sectionHistory");
  expect(moved.section).toBe("B");
  expect(moved.sectionHistory).toHaveLength(1);
  expect(moved.sectionSince).toBe(effective);
  expect((await SectionMove.findById(third)).status).toBe("Applied");
  expect((await get("transferee", "courses")).items.map((c) => c.section)).toEqual(["B"]);
  expect((await get("transferee", "timetable")).transfer).toBeUndefined();
});
test("registrar placement checks authority, current capacity, programme history and identity", async () => {
  const src = await Program.findOne({ code: "BT" });
  const dep = await Department.create({ code: "PL", name: "Placement" });
  const dest = await Program.create({
    department: dep._id,
    code: "PLB",
    name: "Placement B",
    semesters: 8,
  });
  const base = { batch: 2040, semester: 1, section: "K" };
  for (const p of [src, dest])
    await Course.create({
      ...base,
      department: p.department,
      program: p._id,
      faculty: users.faculty,
      code: "COMMON",
      name: "Shared",
      credits: 2,
    });
  const fee = await FeePlan.create({
    program: dest._id,
    batch: 2040,
    semester: 1,
    title: "Initial",
    author: users.admin,
    dates: ["2040-01-01"],
    lines: [{ label: "Start", amount: 10 }],
  });
  const intake = await Intake.create({
    plan: fee._id,
    issuer: users.super_admin,
    capacity: 1,
    section: "K",
  });
  const student = await User.create({
    name: "Synthetic placement",
    email: "place@college.test",
    role: "student",
    department: src.department,
    passwordHash: "unused",
  });
  const row = await Enrollment.create({
    ...base,
    student: student._id,
    program: src._id,
    department: src.department,
    rollNumber: "PLACEMENT1",
    erpNumber: "SID-PLACE",
  });
  const data = {
    enrollment: row.id,
    section: "K",
    programCode: "PLB",
    effective: today(),
    reason: "Initial placement correction",
  };
  const send = (body) => call("hod", "post", "university/transfer", body);
  await Enrollment.updateOne({ _id: row._id }, { $set: { sectionSince: today() } });
  const denied = (await send(data).expect(200)).body.data;
  expect(denied.blockers.join(" ")).toContain("initial first-semester");
  await send({ ...data, confirm: denied.digest }).expect(409);
  await Enrollment.updateOne({ _id: row._id }, { $unset: { sectionSince: 1 } });
  const preview = (await send(data).expect(200)).body.data;
  expect(preview.blockers).toEqual([]);
  const move = (await send({ ...data, confirm: preview.digest }).expect(200)).body.data.id;
  const path = "university/placements";
  const approve = (role) =>
    call(role, "post", path, { move, approve: true, reason: "Verified course mapping" });
  const reviewer = await User.create({
    role: "admin",
    name: "Placement reviewer",
    email: "reviewer@college.test",
    passwordHash: "unused",
    mustChangePassword: false,
  });
  tokens.reviewer = (await issue({ cookie: () => {} }, reviewer, config)).accessToken;
  await approve("hod").expect(403);
  await approve("reviewer").expect(403);
  await Duty.create({
    holder: reviewer._id,
    duty: "registrar",
    issuer: users.super_admin,
    reason: "Placement",
    start: new Date(Date.now() - 1000),
    expiry: new Date(Date.now() + 60000),
  });
  expect((await get("reviewer", path + "?q=PLB")).total).toBe(1);
  await Intake.updateOne({ _id: intake._id }, { $set: { capacity: 2 } });
  await approve("reviewer").expect(409);
  await Intake.updateOne({ _id: intake._id }, { $set: { capacity: 1 } });
  await approve("reviewer").expect(200);
  await approve("reviewer").expect(409);
  const current = await Enrollment.findById(row.id).select("+sectionHistory");
  expect(current.erpNumber).toBe(row.erpNumber);
  expect(String(current.program)).toBe(dest.id);
  expect(String(current.sectionHistory[0].program)).toBe(src.id);
  expect(String((await User.findById(student.id)).department)).toBe(dep.id);
});

test("a promoted learner keeps earlier marks and attendance after registrar transfer", async () => {
  const src = await Program.findOne({ code: "BT" });
  const dep = await Department.create({ name: "Advanced transfer", code: "ADVT" });
  const dest = await Program.create({
    name: "Transfer course",
    code: "NEXT",
    department: dep._id,
    semesters: 8,
  });
  const base = { batch: 2041, semester: 2, section: "G" };
  for (const p of [src, dest])
    await Course.create({
      ...base,
      program: p._id,
      department: p.department,
      code: "SHARED",
      name: "Shared",
      credits: 2,
      faculty: users.faculty,
    });
  const old = await Course.create({
    ...base,
    semester: 1,
    program: src._id,
    department: src.department,
    code: "PRIOR",
    name: "Prior",
    credits: 3,
    faculty: users.faculty,
  });
  const fee = await FeePlan.create({
    program: dest._id,
    batch: 2041,
    semester: 2,
    title: "Second",
    author: users.admin,
    dates: ["2041-01-01"],
    lines: [{ label: "Fee", amount: 10 }],
  });
  await Intake.create({ plan: fee._id, issuer: users.super_admin, capacity: 2, section: "G" });
  const student = await User.create({
    name: "Promoted",
    role: "student",
    department: src.department,
    email: "promoted@college.test",
    passwordHash: "unused",
    mustChangePassword: false,
  });
  const term = new mongoose.Types.ObjectId();
  const row = await Enrollment.create({
    ...base,
    program: src._id,
    department: src.department,
    student: student._id,
    rollNumber: "PROMOTED",
    term,
    transitions: [{ from: 1, to: 2, actor: users.admin, date: new Date(), term }],
  });
  const groups = [];
  for (const p of [src, dest]) {
    const offer = await Elective.create({
      program: p._id,
      issuer: users.admin,
      term,
      semester: 2,
      batch: 2041,
      sections: ["G"],
      code: "LINK41",
      name: "Linked elective",
      capacity: 1,
    });
    await Course.create({
      ...base,
      program: p._id,
      department: p.department,
      code: offer.code,
      name: offer.name,
      faculty: users.faculty,
      credits: 2,
      elective: offer._id,
      electiveTerm: term,
    });
    groups.push(offer);
  }
  await Enrollment.updateOne(
    { _id: row._id },
    { $set: { elective: groups[0]._id, electiveSince: today() } },
  );
  const registration = await Registration.create({
    student: student._id,
    term,
    semester: 2,
    address: "Synthetic address",
    status: "Approved",
    snapshot: { elective: { _id: groups[0]._id } },
  });
  const key = { course: old._id, student: student._id, updatedBy: users.faculty };
  const mark = await Mark.create({ ...key, internal: 23, external: 55, withheld: true });
  await mongoose
    .model("Attendance")
    .create({ ...key, date: "2025-04-01", period: 1, status: "Present" });
  const data = {
    enrollment: row.id,
    programCode: "NEXT",
    section: "G",
    effective: today(),
    reason: "Verified promotion transfer",
  };
  const send = (body) => call("hod", "post", "university/transfer", body);
  const held = await Registration.create({
    student: users.student,
    term,
    semester: 2,
    address: "Synthetic address",
    status: "Submitted",
    snapshot: { elective: { _id: groups[1]._id } },
  });
  await send(data).expect(409);
  await held.deleteOne();
  await Course.updateOne({ elective: groups[1]._id }, { $set: { credits: 3 } });
  await send(data).expect(409);
  await Course.updateOne({ elective: groups[1]._id }, { $set: { credits: 2 } });
  expect((await send(data).expect(200)).body.data.blockers.join(" ")).toContain("prior-semester");
  await Mark.updateOne({ _id: mark._id }, { $set: { withheld: false } });
  const preview = (await send(data).expect(200)).body.data;
  expect(preview.blockers).toEqual([]);
  const move = (await send({ ...data, confirm: preview.digest }).expect(200)).body.data.id;
  const office = await User.create({
    role: "admin",
    name: "New officer",
    email: "transferoffice@college.test",
    passwordHash: "unused",
    mustChangePassword: false,
  });
  tokens.office = (await issue({ cookie: () => {} }, office, config)).accessToken;
  await Duty.create({
    holder: office._id,
    duty: "registrar",
    issuer: users.super_admin,
    reason: "Promotion check",
    start: new Date(Date.now() - 1000),
    expiry: new Date(Date.now() + 60000),
  });
  await call("office", "post", "university/placements", {
    move,
    approve: true,
    reason: "Verified prior results",
  }).expect(200);
  const changed = await Enrollment.findById(row.id);
  expect(String(changed.program)).toBe(dest.id);
  expect(changed.erpNumber).toBe(row.erpNumber);
  expect(changed.transitions).toHaveLength(1);
  expect(String(changed.elective)).toBe(groups[1].id);
  expect(await Registration.countDocuments(seatFilter([groups[0]._id]))).toBe(0);
  expect(await Registration.countDocuments(seatFilter([groups[1]._id]))).toBe(1);
  const evidence = await Registration.findById(registration._id);
  expect(String(evidence.snapshot.elective._id)).toBe(groups[0].id);
  expect(evidence.history.at(-1).status).toBe("Transferred");
  tokens.promoted = (
    await issue(
      { cookie: () => {} },
      await User.findById(student.id).select("+credentialVersion"),
      config,
    )
  ).accessToken;
  expect((await get("promoted", "marks/mine")).items.find((c) => c.code === "PRIOR").total).toBe(
    78,
  );
  expect(
    (await get("promoted", "attendance/mine")).items.find((c) => c.code === "PRIOR").percent,
  ).toBe(100);
});
test("paper applications, detention, private admission and atomic publication", async () => {
  const template = await Course.findById(c1).select("-_id -__v -createdAt -updatedAt").lean();
  const group = {
    program: template.program,
    department: template.department,
    section: "TEST",
    semester: 1,
    batch: 2050,
  };
  const subject = await Course.create({ ...template, ...group, code: "PAPER" });
  const ids = [];
  for (const role of ["applicant", "second"]) {
    const user = await User.create({
      role: "student",
      name: role,
      department: group.department,
      email: role + "@applicant.test",
      passwordHash: "unused",
      mustChangePassword: false,
    });
    ids.push(user.id);
    tokens[role] = (await issue({ cookie: () => {} }, user, config)).accessToken;
    await Enrollment.create({ ...group, student: user._id, rollNumber: "PAPER" + ids.length });
  }
  const fields = {
    course: subject.id,
    version: null,
    title: "Application paper",
    date: today(),
    opens: today(),
    closes: today(),
    start: "04:00",
    end: "05:00",
    room: "TEST-PAPER",
    capacity: 2,
    checkAttendance: true,
    requireClearance: true,
  };
  const id = (await call("hod", "post", "exams", fields).expect(200)).body.data.id;
  const path = "exams/" + id + "/";
  const act = (role, action, version, values = {}) =>
    call(role, "post", path + action, { version, ...values });
  await call("applicant", "get", path + "card").expect(409);
  await act("applicant", "apply", 0).expect(200);
  await act("applicant", "apply", 1).expect(409);
  await act("second", "apply", 1).expect(200);
  const decision = { student: ids[0], decision: "Approved", note: "Attendance exemption reviewed" };
  await act("faculty", "decide", 2, decision).expect(403);
  await act("hod", "decide", 2, decision).expect(200);
  await act("hod", "decide", 3, { ...decision, student: ids[1], decision: "Detained" }).expect(200);
  expect((await get("applicant", path + "card")).seat).toBe(1);
  await call("second", "get", path + "card").expect(409);
  expect((await get("hod", path + "seating")).items).toHaveLength(1);
  const scores = { internal: 25, external: 60 };
  await act("faculty", "score", 4, { ...scores, student: ids[1] }).expect(409);
  await act("faculty", "score", 4, { ...scores, student: ids[0] }).expect(200);
  await act("faculty", "submit", 5).expect(200);
  await act("hod", "approve", 6).expect(200);
  const papers = [{ exam: id, version: 7 }];
  const release = "exams/results/publish";
  await call("faculty", "post", release, { papers }).expect(403);
  await call("admin", "post", release, {
    papers: [...papers, { exam: new mongoose.Types.ObjectId().toString(), version: 0 }],
  }).expect(404);
  expect((await Exam.findById(id)).phase).toBe("Approved");
  const result = (await call("admin", "post", release, { papers }).expect(200)).body.data;
  expect(result.items[0]).toMatchObject({ released: 1, detained: 1, average: 85, passed: 1 });
  expect((await get("second", "exams")).items[0].total).toBeUndefined();
  expect((await get("applicant", "exams")).items[0].total).toBe(85);
});
test("library scans isolate visits, consume one token and require reasoned corrections", async () => {
  const key = "campus/visits";
  const card = async () =>
    (await call("student", "post", "desk/card", { purpose: "Library" }).expect(200)).body.data
      .token;
  const input = { branch: "CENTRAL", station: "G1", mode: "Entry", token: await card() };
  const before = await mongoose.model("Attendance").countDocuments();
  await call("student", "post", key, input).expect(403);
  const visit = (await call("admin", "post", key, input).expect(200)).body.data.id;
  await call("admin", "post", key, input).expect(409);
  await call("admin", "post", key, { ...input, token: await card() }).expect(409);
  const path = key + "?branch=CENTRAL&date=" + today();
  expect((await get("admin", path)).inside).toBe(1);
  await call("admin", "post", key + "/correct", {
    station: "G1",
    visit,
    reason: "Missed exit confirmed",
  }).expect(200);
  expect((await get("admin", path)).inside).toBe(0);
  expect(await mongoose.model("Attendance").countDocuments()).toBe(before);
});
test("bed holds protect legacy allocation, expire and permit adjacent maintenance", async () => {
  const start = today(),
    end = new Date(Date.parse(start) + 86400000).toISOString().slice(0, 10);
  const room = "BOARD";
  const id = (
    await call("admin", "post", "campus", {
      kind: "Hostel",
      code: room,
      name: "North board",
      details: "Ground floor",
      capacity: 1,
    }).expect(201)
  ).body.data.id;
  const book = (email) =>
    call("admin", "post", "campus/beds", { room, start, end, unit: 1, mode: "Hold", email });
  const email = "beduser@college.test";
  for (const address of [email, "otherbed@college.test"])
    await User.create({ name: address, role: "student", email: address, passwordHash: "unused" });
  const pair = await Promise.all([book(email), book("otherbed@college.test")]);
  expect(pair.map((r) => r.status).sort()).toEqual([200, 409]);
  const catalog = (filter) =>
    get("student", "campus?kind=Hostel&view=catalog&q=BOARD&filter=" + filter);
  expect((await catalog("Available")).total).toBe(0);
  expect((await catalog("Full")).total).toBe(1);
  const booking = pair.find((r) => r.status === 200).body.data.id;
  const path = "campus/beds?room=BOARD&start=" + start + "&end=" + end;
  expect((await get("admin", path)).available).toBe(0);
  await call("admin", "post", "campus/" + id + "/assign", {
    version: 0,
    due: end,
    email,
    unit: 1,
  }).expect(409);
  await mongoose.model("Booking").updateOne({ _id: booking }, { $set: { expires: new Date(0) } });
  expect((await get("admin", path)).available).toBe(1);
  expect((await catalog("Available")).total).toBe(1);
  const next = (await book(email).expect(200)).body.data.id;
  await call("admin", "post", "campus/beds", {
    room,
    start: end,
    end: "2099-01-01",
    unit: 1,
    mode: "Maintenance",
  }).expect(200);
  for (const action of ["Confirm", "Check in"])
    await call("admin", "post", "campus/beds/change", { booking: next, action }).expect(200);
  expect((await get("admin", path)).items[0].status).toBe("Occupied");
});

test("demand letters require independent approval and go stale after payment", async () => {
  const id = (
    await call("accountant", "post", "fees", {
      email: "student@college.test",
      title: "Demand test",
      amount: 25000,
      due: "2099-01-01",
      lines: [{ label: "Tuition", amount: 25000 }],
    }).expect(201)
  ).body.data.id;
  const path = "fees/" + id + "/letter";
  tokens.otherReader = (
    await issue(
      { cookie: () => {} },
      await User.findById(users.student2).select("+credentialVersion"),
      config,
    )
  ).accessToken;
  await call("otherReader", "get", path).expect(404);
  const request = () =>
    call("student", "post", path, { action: "request", recipient: "Test bank" });
  const change = (role, letter, action, version) =>
    call(role, "post", path, { letter, action, version, reason: "Reviewed details" });
  const first = (await request().expect(200)).body.data.id;
  await change("admin", first, "prepare", 0).expect(200);
  await change("admin", first, "approve", 1).expect(403);
  await change("super_admin", first, "approve", 1).expect(200);
  expect((await get("student", path)).row.snapshot.balance).toBe(25000);
  await call("accountant", "post", "fees/" + id + "/payments", {
    amount: 1000,
    reference: "DEMAND-TEST",
  }).expect(201);
  expect((await get("student", path)).changed).toBe(true);
  expect((await get("student", path)).row.snapshot).toBeUndefined();
  await request().expect(200);
  expect((await get("student", path)).row.edition).toBe(2);
});

test("semester registration validates courses and keeps correction history", async () => {
  const name = "Semester applicant";
  const student = await User.create({
    role: "student",
    name,
    email: "registration@college.test",
    passwordHash: "unused",
    mustChangePassword: false,
  });
  tokens.reg = (await issue({ cookie: () => {} }, student, config)).accessToken;
  const term = await mongoose
    .model("AcademicTerm")
    .create({ name: "Registration fixture", start: "2020-01-01", end: "2099-01-01" });
  const { section, program, department, semester, batch } = await Course.findById(c1);
  await Enrollment.create({
    student: student._id,
    section,
    program,
    department,
    semester,
    batch,
    term: term._id,
    rollNumber: "REGTEST",
  });
  const path = "registry/registration";
  const offer = {
    session: term.name,
    program: (await Program.findById(program)).code,
    semester,
    capacity: 1,
    name: "Design methods",
    teaching: { faculty: "faculty@college.test", batch, sections: [section], credits: 2 },
    code: "DS101",
  };
  await call("reg", "post", path + "/elective", offer).expect(403);
  const elective = (await call("admin", "post", path + "/elective", offer).expect(201)).body.data
    .id;
  const course = await Course.findOne({ elective });
  const roster = () => get("faculty", "marks?course=" + course.id);
  expect((await roster()).total).toBe(0);
  const available = async () => (await get("reg", path)).electives[0].available;
  expect(await available()).toBe(1);
  const info = (await get("reg", path + "?size=10")).eligibility;
  const input = {
    courses: info.courses.map((c) => c._id),
    term: term.id,
    version: null,
    elective,
    address: "123 Synthetic Street",
  };
  await call("reg", "post", path, { ...input, courses: [c4] }).expect(409);
  const registration = (await call("reg", "post", path, input).expect(200)).body.data.id;
  const decision = (role, status, version) =>
    call(role, "post", path + "/decision", {
      registration,
      status,
      version,
      reason: "Reviewed application",
    });
  expect(await available()).toBe(0);
  await decision("reg", "Approved", 0).expect(403);
  await decision("admin", "Correction", 0).expect(200);
  expect(await available()).toBe(1);
  await call("reg", "post", path, { ...input, version: 1, address: "124 Synthetic Street" }).expect(
    200,
  );
  await decision("admin", "Approved", 2).expect(200);
  expect((await roster()).total).toBe(1);
  expect(
    (await get("faculty", "attendance?course=" + course.id + "&date=" + today() + "&period=1"))
      .total,
  ).toBe(1);
  expect((await get("reg", "services")).courses.some((c) => c._id === course.id)).toBe(true);
  expect((await get("student", "services")).courses.some((c) => c._id === course.id)).toBe(false);
  expect((await get("reg", path)).items[0].history).toHaveLength(4);
  expect((await get("student", path + "?q=REGTEST")).total).toBe(0);
});

test("cheques remain unpaid until independently cleared exactly once", async () => {
  const id = (
    await call("accountant", "post", "fees", {
      title: "Cheque test",
      amount: 5000,
      due: "2099-01-01",
      email: "student@college.test",
    }).expect(201)
  ).body.data.id;
  const path = "fees/" + id;
  await call("admin", "post", path + "/payments", {
    amount: 2000,
    method: "Cheque",
    reference: "CHQ-100",
  }).expect(201);
  const invoice = await Invoice.findById(id);
  expect(invoice.paid).toBe(0);
  expect(invoice.payments.length).toBe(0);
  const check = (r) =>
    call(r, "post", path + "/cheques", {
      state: "Cleared",
      note: "Bank confirmed",
      cheque: invoice.cheques[0].id,
    });
  await check("admin").expect(403);
  await check("super_admin").expect(201);
  await check("super_admin").expect(409);
  expect((await Invoice.findById(id)).paid).toBe(2000);
});

test("service threads restrict courses and replies, preserve versions and separate finance", async () => {
  const student = await User.create({
    role: "student",
    mustChangePassword: false,
    name: "Service user",
    email: "service@college.test",
    passwordHash: "unused",
  });
  tokens.service = (await issue({ cookie: () => {} }, student, config)).accessToken;
  const { section, program, department, semester, batch } = await Course.findById(c1);
  await Enrollment.create({
    student: student._id,
    section,
    program,
    department,
    semester,
    batch,
    rollNumber: "SERVICE",
  });
  const open = (kind, extra) =>
    call("service", "post", "services", { kind, note: "Private question", ...extra });
  await open("Exam query", { course: c4 }).expect(404);
  const id = (await open("Mentoring", { course: c1 }).expect(201)).body.data.id;
  const answer = (role, action, version) =>
    call(role, "post", "services/" + id + "/respond", { action, version, note: "Private answer" });
  await answer("faculty2", "Answer", 0).expect(404);
  await answer("service", "Answer", 0).expect(403);
  await answer("faculty", "Answer", 0).expect(200);
  await answer("service", "Reply", 0).expect(409);
  await answer("service", "Reply", 1).expect(200);
  expect((await get("admin", "services")).total).toBe(0);
  expect((await get("student", "services")).total).toBe(0);
  expect((await get("service", "services?q=CS101")).items[0].events).toHaveLength(3);
  const officer = await User.create({
    role: "admin",
    name: "Appeals",
    email: "appeals@college.test",
    passwordHash: "unused",
    mustChangePassword: false,
  });
  tokens.appeals = (await issue({ cookie: () => {} }, officer, config)).accessToken;
  const original = await mongoose.model("Grievance").create({
    student: student._id,
    category: "Academic",
    subject: "Result review",
    detail: "Synthetic test",
    stage: "Resolved",
    reviewer: users.admin,
  });
  const appeal = () => open("Grievance appeal", { grievance: original.id });
  const appoint = (holder) =>
    Duty.create({
      holder,
      duty: "appeals",
      issuer: users.super_admin,
      start: new Date(),
      expiry: new Date(Date.now() + 60000),
      reason: "Appeal handling",
    });
  await appoint(users.admin);
  await appeal().expect(409);
  const appointment = await appoint(officer._id);
  await appeal().expect(201);
  expect((await get("admin", "services?filter=Grievance%20appeal")).total).toBe(0);
  expect((await get("appeals", "services?filter=Grievance%20appeal")).total).toBe(1);
  appointment.revokedAt = new Date();
  await appointment.save();
  expect((await get("appeals", "services?filter=Grievance%20appeal")).total).toBe(0);
  await open("Receipt review", { reference: "NOTMINE" }).expect(404);
  const invoice = (
    await call("accountant", "post", "fees", {
      title: "Service payment",
      amount: 5000,
      due: "2099-01-01",
      email: student.email,
    }).expect(201)
  ).body.data.id;
  await call("admin", "post", "fees/" + invoice + "/payments", {
    amount: 2000,
    method: "Cash",
    reference: "SERV-100",
  }).expect(201);
  await open("Receipt review", { reference: "SERV-100" }).expect(201);
  const compare = (role, lines) => call(role, "post", "fees/statement/compare", { lines });
  const line = { reference: "SERV-100", amount: 2000 };
  await compare("service", [line]).expect(403);
  await compare("admin", [line, line]).expect(400);
  const result = (
    await compare("accountant", [line, { reference: "UNKNOWN", amount: 400 }]).expect(200)
  ).body.data;
  expect(result.items.map((r) => r.status)).toEqual(["Matched", "Missing"]);
  expect(
    (await compare("accountant", [{ ...line, amount: 2010 }]).expect(200)).body.data.matched,
  ).toBe(0);
  expect((await get("accountant", "services")).items[0].receiptInfo.amount).toBe(2000);
  await open("Past paper", { reference: "CS101 2025" }).expect(201);
  expect((await get("faculty", "services?filter=Past%20paper")).total).toBe(0);
  const grant = await Duty.create({
    holder: users.faculty,
    duty: "librarian",
    issuer: users.super_admin,
    start: new Date(),
    expiry: new Date(Date.now() + 60000),
    reason: "Archive requests",
  });
  const report = await get("faculty", "services?filter=Past%20paper");
  expect(report.breakdown[0]).toMatchObject({
    _id: { status: "Open", kind: "Past paper" },
    count: 1,
  });
  grant.revokedAt = new Date();
  await grant.save();
  expect((await get("faculty", "services?filter=Past%20paper")).total).toBe(0);
  const audit = await mongoose.model("Audit").find({ resource: "services", target: id }).lean();
  expect(audit.map((e) => e.action)).toEqual(expect.arrayContaining(["create", "Answer", "Reply"]));
  expect(JSON.stringify(audit)).not.toContain("Private question");
});
test("hostel outpass requires allocation, different gate officer and unrevoked duty", async () => {
  const start = today(),
    end = "2099-01-01";
  const applicant = await User.create({
    mustChangePassword: false,
    name: "Resident",
    role: "student",
    email: "passuser@college.test",
    passwordHash: "unused",
  });
  tokens.resident = (await issue({ cookie: () => {} }, applicant, config)).accessToken;
  const { section, program, department, semester, batch } = await Course.findById(c1);
  await Enrollment.create({
    student: applicant._id,
    section,
    program,
    department,
    semester,
    batch,
    rollNumber: "OUTPASS",
  });
  const apply = () =>
    call("resident", "post", "services", {
      kind: "Hostel leave",
      start,
      end: start,
      note: "Private destination",
    });
  await apply().expect(409);
  const room = (
    await call("admin", "post", "campus", {
      kind: "Hostel",
      code: "PASSROOM",
      name: "South hall",
      details: "Block two",
      capacity: 2,
    }).expect(201)
  ).body.data.id;
  await call("admin", "post", "campus/" + room + "/assign", {
    version: 0,
    email: applicant.email,
    due: end,
    unit: 1,
  }).expect(200);
  const id = (await apply().expect(201)).body.data.id;
  await apply().expect(409);
  const grant = (holder, duty) =>
    Duty.create({
      holder: users[holder],
      duty,
      issuer: users.super_admin,
      start: new Date(),
      expiry: new Date(Date.now() + 60000),
      reason: "Testing duties",
    });
  await grant("faculty", "warden");
  await grant("faculty", "gate");
  const gate = await grant("faculty2", "gate");
  const act = (role, action, version, code) =>
    call(role, "post", "services/" + id + "/respond", {
      code,
      action,
      version,
      note: "Identity checked",
    });
  await act("faculty2", "Approve", 0).expect(404);
  await act("faculty", "Approve", 0).expect(200);
  await act("faculty", "Exit", 1).expect(403);
  expect(JSON.stringify(await get("faculty2", "services"))).not.toContain("Private destination");
  gate.revokedAt = new Date();
  await gate.save();
  await act("faculty2", "Exit", 1).expect(404);
  await grant("faculty2", "gate");
  await act("faculty2", "Exit", 1).expect(400);
  const key = "services/" + id + "/pass";
  await call("student", "post", key, {}).expect(409);
  const exitCode = (await call("resident", "post", key, {}).expect(200)).body.data.code;
  await act("faculty2", "Exit", 1, exitCode).expect(200);
  await act("faculty2", "Exit", 1).expect(409);
  await act("faculty2", "Return", 2, exitCode).expect(409);
  const returnCode = (await call("resident", "post", key, {}).expect(200)).body.data.code;
  await act("faculty2", "Return", 2, returnCode).expect(200);
  expect((await get("faculty2", "services?filter=Hostel%20leave")).total).toBe(0);
  expect((await get("resident", "services")).items[0].status).toBe("Returned");
});

test("private appointments serialize bookings and keep identities outside shared audits", async () => {
  const route = "support/appointments";
  const grant = await Duty.create({
    duty: "counsellor",
    holder: users.faculty,
    issuer: users.super_admin,
    start: new Date(),
    expiry: new Date(Date.now() + 7 * 86400000),
    reason: "Synthetic schedule",
  });
  const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const publish = (role) => call(role, "post", route, { action: "Publish", date, time: "09:30" });
  await publish("student").expect(403);
  await publish("faculty2").expect(403);
  const slot = (await publish("faculty").expect(200)).body.data.id;
  await call("admin", "get", route).expect(403);
  const book = (r) => call(r, "post", route, { slot, action: "Book", version: 0 });
  const student = await User.create({
    name: "Other",
    role: "student",
    email: "other-appt@college.test",
    passwordHash: "unused",
    mustChangePassword: false,
  });
  tokens.altappt = (await issue({ cookie: () => {} }, student, config)).accessToken;
  const actors = ["student", "altappt"];
  const attempts = await Promise.all(actors.map(book));
  expect(attempts.map((a) => a.status).sort()).toEqual([200, 409]);
  const i = attempts.findIndex((r) => r.status === 200);
  expect((await get(actors[1 - i], route)).total).toBe(0);
  expect((await get("faculty", route)).items[0].state).toBe("Booked");
  expect(await mongoose.model("Audit").countDocuments({ target: slot })).toBe(0);
  grant.revokedAt = new Date();
  await grant.save();
  await call("faculty", "get", route).expect(403);
  await call(actors[i], "post", route, { slot, version: 1, action: "Cancel" }).expect(200);
});
