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
  // At most 512 validated submissions per tenant, processed in serial transactions
  // of at most 48 registers. Excess callers receive the pre-write retry code.
  if (groups.depth >= 512)
    fail(503, "Too many pending register saves. Retry shortly.", "REGISTER_BUSY");
  const key = JSON.stringify([input.date, input.period, active().version]);
  let group = groups.get(key);
  if (!group) {
    group = { jobs: [], courses: new Set() };
    groups.set(key, group);
    group.task = new Promise((resolve) => setTimeout(resolve, 12)).then(async () => {
      // Continue filling a waiting group while the previous transaction commits.
      // Detach before the first await in flush so retries see an immutable job list.
      const task = groups.tail.then(() => {
        if (groups.get(key) === group) groups.delete(key);
        return flush(group.jobs);
      });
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
  if (group.jobs.length >= 48) groups.delete(key);
  return group.task
    .then((saved) => saved.has(job))
    .finally(() => {
      groups.depth--;
    });
}
// One indexed read for ordinary parallel sections. Historical transfers and
// electives keep the full date-sensitive membership predicate.
async function rostersFor(courses, date) {
  const rosters = new Map(),
    groups = new Map();
  for (const c of courses) {
    if (c.elective) continue;
    const { program, batch, semester } = c;
    const key = [program, batch, semester].join(":");
    if (!groups.has(key))
      groups.set(key, { scope: { program, batch, semester }, sections: new Set() });
    groups.get(key).sections.add(c.section);
  }
  for (const { scope, sections } of groups.values()) {
    if (sections.size < 2) continue;
    const filter = { ...scope, section: { $in: [...sections] } };
    if (await Enrollment.exists({ ...scope, "sectionHistory.from": filter.section })) continue;
    const rows = await Enrollment.aggregate([
      {
        $match: {
          ...filter,
          $or: [{ sectionSince: { $exists: false } }, { sectionSince: { $lte: date } }],
        },
      },
      { $group: { _id: "$section", students: { $addToSet: "$student" } } },
    ]);
    for (const section of sections)
      rosters.set([scope.program, scope.batch, scope.semester, section].join(":"), []);
    for (const row of rows)
      rosters.set([scope.program, scope.batch, scope.semester, row._id].join(":"), row.students);
  }
  return async (course) => {
    const key = [course.program, course.batch, course.semester, course.section].join(":");
    if (!course.elective && rosters.has(key)) return rosters.get(key);
    return Enrollment.distinct("student", initialScope(course, date));
  };
}
async function flush(jobs) {
  const { date, period } = jobs[0].input;
  return mutate(
    async (session) => {
      const saved = new Set();
      // Keep all exclusions in the transaction snapshot. A bounded indexed
      // existence check per source avoids serial client/database round trips.
      const subjects = jobs.map((j) => new Types.ObjectId(j.input.course));
      const courses = await Course.aggregate([
        { $match: { _id: { $in: subjects } } },
        ...[RegisterClock, Attendance, Lecture].flatMap((Model) => [
          {
            $lookup: {
              from: Model.collection.name,
              localField: "_id",
              foreignField: "course",
              pipeline: [{ $match: { date, period } }, { $limit: 1 }, { $project: { _id: 1 } }],
              as: "existing",
            },
          },
          { $match: { "existing.0": { $exists: false } } },
        ]),
        { $project: { existing: 0 } },
      ]).session(session);
      const byId = new Map(courses.map((c) => [String(c._id), c]));
      const eligible = jobs.filter(({ actor, input }) =>
        byId.get(input.course)?.faculty?.equals(actor._id),
      );
      const rosterFor = await rostersFor(
        eligible.map((j) => byId.get(j.input.course)),
        date,
      );
      const clocks = [],
        changes = [],
        records = [],
        audits = [];
      for (const job of eligible) {
        const { actor, input } = job;
        const course = byId.get(input.course);
        const roster = await rosterFor(course);
        // Resolve each validated identifier to its existing BSON value once.
        const allowed = new Map(roster.map((id) => [id.toHexString(), id]));
        const students = [];
        for (const r of input.rows) {
          const id = allowed.get(r.student);
          if (!id) break;
          students.push(id);
          allowed.delete(r.student);
        }
        if (students.length !== input.rows.length) continue;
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
        for (let i = 0; i < students.length; i++) {
          const student = students[i],
            r = input.rows[i];
          records.push({
            createdAt: now,
            updatedAt: now,
            __v: 0,
            course: course._id,
            date,
            period,
            student,
            updatedBy: editor,
            status: r.status,
          });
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
