import { Types } from "mongoose";
import { connection } from "../config/tenant.js";
import { active, working } from "../config/rules.js";
import { Course, Enrollment } from "../models/Academic.js";
import { Lecture } from "../models/Lecture.js";
import { RegisterClock, RegisterChange, Attendance } from "../models/Teaching.js";
import { Audit } from "../models/Operations.js";
import { fail } from "../utils/http.js";
import { mutate } from "./registrar.js";
import { initialScope } from "./registerClock.js";

// Only initial, validated, ordinary faculty sessions are eligible. All other
// writes resume in their original request context through saveRegister.
const queues = new WeakMap();
export function firstRegister(actor, kind, input) {
  if (
    kind !== "attendance" ||
    actor.role !== "faculty" ||
    input.reason ||
    !working(input.date) ||
    input.rows.some((r) => r.version !== null)
  )
    return false;
  const db = connection();
  let groups = queues.get(db);
  if (!groups) {
    groups = new Map();
    groups.depth = 0;
    groups.tail = Promise.resolve();
    queues.set(db, groups);
  }
  if (groups.depth >= 150)
    fail(503, "Too many pending register saves. Retry shortly.", "REGISTER_BUSY");
  const key = JSON.stringify([input.date, input.period, active().version]);
  let group = groups.get(key);
  if (!group) {
    group = { jobs: [], courses: new Set() };
    groups.set(key, group);
    group.task = new Promise((resolve) => setTimeout(resolve, 12)).then(async () => {
      if (groups.get(key) === group) groups.delete(key);
      const task = groups.tail.then(() => flush(group.jobs));
      groups.tail = task.then(
        () => {},
        () => {},
      );
      return task;
    });
  }
  if (group.courses.has(input.course)) return false;
  group.courses.add(input.course);
  groups.depth++;
  const job = { actor, input };
  group.jobs.push(job);
  if (group.jobs.length >= 32) groups.delete(key);
  return group.task
    .then((saved) => saved.has(job))
    .finally(() => {
      groups.depth--;
    });
}
async function flush(jobs) {
  const { date, period } = jobs[0].input;
  return mutate(
    async (session) => {
      const saved = new Set();
      const subjects = jobs.map((j) => j.input.course);
      const where = { date, period, course: { $in: subjects } };
      const excluded = new Set();
      for (const Model of [RegisterClock, Attendance, Lecture]) {
        for (const id of await Model.distinct("course", where)) excluded.add(String(id));
      }
      const courses = await Course.find({ _id: { $in: subjects } }).lean();
      const eligible = jobs.filter(
        ({ actor, input }) =>
          !excluded.has(input.course) &&
          courses.some((c) => String(c._id) === input.course && c.faculty.equals(actor._id)),
      );
      const clocks = [],
        changes = [],
        records = [],
        audits = [];
      for (const job of eligible) {
        const { actor, input } = job;
        const course = courses.find((c) => String(c._id) === input.course);
        const roster = await Enrollment.distinct("student", initialScope(course, date));
        const allowed = new Set(roster.map(String));
        if (!input.rows.every((r) => allowed.delete(r.student))) continue;
        const now = new Date();
        const base = { createdAt: now, updatedAt: now, __v: 0 };
        const register = new Types.ObjectId(),
          editor = actor._id;
        const key = { course: course._id, date, period };
        clocks.push({
          ...base,
          ...key,
          _id: register,
          roster,
          teacher: editor,
          editor,
          firstMarkedAt: now,
          lockedAt: new Date(+now + 86400000),
          revision: 1,
        });
        const edits = [];
        for (const r of input.rows) {
          const student = new Types.ObjectId(r.student);
          records.push({ ...base, ...key, student, updatedBy: editor, status: r.status });
          edits.push({ _id: new Types.ObjectId(), student, before: "Unmarked", after: r.status });
        }
        changes.push({
          ...base,
          register,
          revision: 1,
          department: course.department,
          editor,
          changes: edits,
        });
        audits.push({
          ...base,
          actor: editor,
          name: actor.name,
          resource: "attendance",
          action: "save",
          target: input.course,
          count: edits.length,
        });
        saved.add(job);
      }
      if (saved.size) {
        // Explicit session is required for driver-level writes. No client-supplied
        // objects are spread into the documents. All fields are built above.
        for (const [model, docs] of [
          [RegisterClock, clocks],
          [Attendance, records],
          [RegisterChange, changes],
          [Audit, audits],
        ]) {
          const result = await model.collection.insertMany(docs, { session });
          if (!result.acknowledged || result.insertedCount !== docs.length)
            fail(409, "Incomplete register save. Reload before retrying.");
        }
      }
      return saved;
    },
    { auditPerRegister: true },
  );
}
