import { pastStudentScope, slotsAt } from "./timetableHistory.js";
import { marksFor, currentCourses } from "./studentReads.js";
import { connection } from "../config/tenant.js";
import { Release } from "../models/Support.js";
import { SectionMove } from "../models/SectionMove.js";
import { Duty, activeDuty } from "../models/Duty.js";
import { registerScope, guardRegister, timing, conflict } from "./registerClock.js";
import { active, working, scaleFor, checkScore } from "../config/rules.js";
import { Course, Enrollment } from "../models/Academic.js";
import { Types } from "mongoose";
import { Lecture } from "../models/Lecture.js";
import { attendanceCourse, protectCover } from "./lectures.js";
import { Attendance, Mark, Slot, Exam } from "../models/Teaching.js";
import { User } from "../models/User.js";
import { scope, target, mutate } from "./registrar.js";
import { grade, attendanceSummary, average, policy } from "../config/grading.js";
import { fail } from "../utils/http.js";

export const cohort = ({ program, batch, semester, section, elective, electiveTerm }) => ({
  ...(elective ? { elective, term: electiveTerm } : {}),
  program,
  batch,
  semester,
  section,
});
const literal = (q) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
export function pageOf(items, { page, size, sort, order }) {
  const direction = order === "desc" ? -1 : 1;
  items.sort(
    (a, b) =>
      direction *
        String(a[sort] ?? "").localeCompare(String(b[sort] ?? ""), "en", { numeric: true }) ||
      String(a._id).localeCompare(String(b._id)),
  );
  return { items: items.slice((page - 1) * size, page * size), total: items.length, page, size };
}
export async function summaries(filter, key) {
  const rows = await Attendance.aggregate([
    { $match: filter },
    { $group: { _id: { id: "$" + key, status: "$status" }, count: { $sum: 1 } } },
  ]);
  const map = new Map();
  for (const { _id, count } of rows) {
    const id = String(_id.id);
    if (!map.has(id)) map.set(id, {});
    map.get(id)[_id.status] = count;
  }
  return (id) => attendanceSummary(map.get(String(id)));
}
export async function register(actor, kind, query) {
  const course =
    kind === "attendance"
      ? await attendanceCourse(actor, query)
      : await target("courses", query.course, actor);
  const attendance = kind === "attendance";
  const filter = attendance
    ? await registerScope(course, query.date, query.period)
    : cohort(course);
  if (query.q) {
    const regex = literal(query.q);
    const ids = await User.distinct("_id", {
      role: "student",
      department: course.department,
      name: regex,
    });
    filter.$or = [{ erpNumber: regex }, { rollNumber: regex }, { student: { $in: ids } }];
  }
  const enrolled = await Enrollment.find(filter)
    .select("student rollNumber erpNumber")
    .populate("student", "name")
    .lean();
  const where = { course: course._id, student: { $in: enrolled.map((e) => e.student._id) } };
  const Model = attendance ? Attendance : Mark;
  const records = await Model.find(
    attendance ? { ...where, date: query.date, period: query.period } : where,
  ).lean();
  const indexed = new Map(records.map((r) => [String(r.student), r]));
  const summary = attendance ? await summaries(where, "student") : null;
  const rows = enrolled.map(({ student, rollNumber, erpNumber }) => {
    const record = indexed.get(String(student._id));
    return {
      _id: student._id,
      name: student.name,
      erpNumber,
      rollNumber,
      version: record?.__v ?? null,
      ...(attendance
        ? { status: record?.status ?? "Unmarked", ...summary(student._id) }
        : grade(record)),
    };
  });
  const matches = rows.filter(
    (row) =>
      !query.filter ||
      (attendance
        ? query.filter === "Low"
          ? row.low
          : row.status === query.filter
        : query.filter === "Passed"
          ? row.points > 0
          : row.letter === query.filter),
  );
  const exam = attendance
    ? null
    : await Exam.findOne({ course: course._id }).select("title phase scale").lean();
  return {
    ...pageOf(matches, query),
    policy: attendance ? policy : { ...policy, ...(exam?.scale || (await scaleFor(course._id))) },
    roster: enrolled.length,
    actingHead:
      attendance &&
      actor.role === "faculty" &&
      !!(await Duty.exists(activeDuty(actor, "acting_hod"))),
    ...(attendance ? { clock: await timing(query) } : {}),
    exam,
  };
}
// Register transactions already contend on the same tenant catalog document.
// Wait outside MongoDB instead of repeatedly starting doomed transactions.
// The database lock remains authoritative across processes.
const registerQueues = new WeakMap();
export async function writeRegister(original, kind, input) {
  const db = connection();
  const queue = registerQueues.get(db) || { tail: Promise.resolve(), depth: 0 };
  if (queue.depth >= 150)
    fail(503, "Too many pending register saves. Please retry shortly.", "REGISTER_BUSY");
  registerQueues.set(db, queue);
  queue.depth++;
  const before = queue.tail;
  let release;
  queue.tail = new Promise((resolve) => {
    release = resolve;
  });
  await before;
  try {
    return await mutate(() => saveRegister(original, kind, input));
  } finally {
    queue.depth--;
    release();
    if (!queue.depth) registerQueues.delete(db);
  }
}
// Called only inside mutate(), including review of a correction.
export async function saveRegister(original, kind, input) {
  const attendance = kind === "attendance",
    Model = attendance ? Attendance : Mark;
  let actor = original;
  if (attendance && input.reason && actor.role === "faculty") {
    const grant = await Duty.findOne(activeDuty(actor, "acting_hod"));
    if (!grant) fail(403, "No active HOD assignment.");
    actor = { _id: actor._id, department: grant.department, role: "hod" };
  }
  const course = attendance
    ? await attendanceCourse(actor, input)
    : await target("courses", input.course, actor);
  if (!attendance && (await Exam.exists({ course: course._id })))
    fail(409, "Use Examinations to manage this course’s marks.");
  if (attendance && !working(input.date))
    fail(400, "That date is outside the academic working calendar.");
  const scale = attendance ? null : await scaleFor(course._id);
  const students = input.rows.map((r) => r.student);
  if (
    new Set(students).size !== students.length ||
    (await Enrollment.countDocuments({
      $and: [
        attendance ? await registerScope(course, input.date, input.period) : cohort(course),
        { student: { $in: students } },
      ],
    })) !== students.length
  )
    fail(400, "Each student must be enrolled in this class and appear once.");
  const key = {
    course: course._id,
    ...(attendance ? { date: input.date, period: input.period } : {}),
  };
  const existing = await Model.find({ ...key, student: { $in: students } }).lean();
  const versions = new Map(existing.map((r) => [String(r.student), r.__v]));
  const operations = input.rows.map(({ student, version, ...data }) => {
    if ((versions.get(student) ?? null) !== version) conflict();
    if (scale) checkScore(scale, data);
    const values = { ...data, ...(scale ? { scale } : {}), updatedBy: actor._id };
    return version === null
      ? { insertOne: { document: { ...key, student, ...values, __v: 0 } } }
      : {
          updateOne: {
            filter: { ...key, student, __v: version },
            update: { $set: values, $inc: { __v: 1 } },
          },
        };
  });
  const finish = attendance
    ? await guardRegister(actor, course, key, input.rows, existing, input.reason)
    : null;
  const result = await Model.bulkWrite(operations);
  if (result.insertedCount + result.matchedCount !== operations.length) conflict();
  if (finish) await finish();
  return { saved: students.length };
}
async function attendanceCalendar(student, rows) {
  const filter = { student, course: { $in: rows.map((r) => r._id) } };
  const overall = attendanceSummary(
    rows.reduce(
      (sum, r) => ({
        Present: sum.Present + r.present,
        Absent: sum.Absent + r.absent,
        Excused: sum.Excused + r.excused,
      }),
      { Present: 0, Absent: 0, Excused: 0 },
    ),
  );
  const latest = await Attendance.findOne(filter).sort({ date: -1 }).select("date").lean();
  if (!latest) return { overall, days: [] };
  const start = new Date(latest.date.slice(0, 7) + "-01T00:00:00Z");
  start.setUTCMonth(start.getUTCMonth() - 11);
  const count = (status) => ({ $sum: { $cond: [{ $eq: ["$status", status] }, 1, 0] } });
  const days = await Attendance.aggregate([
    { $match: { ...filter, date: { $gte: start.toISOString().slice(0, 10), $lte: latest.date } } },
    {
      $group: {
        _id: "$date",
        present: count("Present"),
        absent: count("Absent"),
        excused: count("Excused"),
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: "$_id", present: 1, absent: 1, excused: 1 } },
  ]);
  return { overall, days };
}
export async function transcript(actor, kind, query, { calendar = false, currentIds } = {}) {
  const student = actor._id;
  const attendance = kind === "attendance";
  let courses,
    marks = [],
    summary;
  if (attendance || actor.role !== "student") {
    const Model = attendance ? Attendance : Mark;
    const historical = await Model.distinct("course", { student });
    const current = currentIds ? { _id: { $in: currentIds } } : await scope(actor, "courses");
    courses = await Course.find({ $or: [current, { _id: { $in: historical } }] })
      .populate("program", "name code")
      .lean();
    summary = attendance ? await summaries({ student }, "course") : null;
    marks = attendance ? [] : await Mark.find({ student, withheld: { $ne: true } }).lean();
  } else {
    const ids = currentIds ?? (await currentCourses(student)).map((c) => c._id);
    ({ courses, marks } = await marksFor({ student, ids }));
  }
  const index = new Map(marks.map((m) => [String(m.course), m]));
  const all = courses.map((c) => ({
    _id: c._id,
    code: c.code,
    name: c.name,
    semester: c.semester,
    program: c.program.code,
    credits: c.credits,
    ...(!attendance
      ? {
          scale: index.get(String(c._id))?.scale,
          creditMode: index.get(String(c._id))?.scale?.creditMode,
        }
      : {}),
    ...(attendance ? summary(c._id) : grade(index.get(String(c._id)))),
  }));
  const search = literal(query.q);
  const selected = all.filter(
    (r) =>
      (!query.semester || query.semester === r.semester) &&
      (!query.program || r.program === query.program),
  );
  const rows = selected.filter(
    (r) =>
      search.test(r.name + " " + r.code) &&
      (!query.filter ||
        (attendance
          ? query.filter === "Low"
            ? r.low
            : !r.low
          : query.filter === "Passed"
            ? r.points > 0
            : r.letter === query.filter)),
  );
  const programs = [...new Set(all.map((r) => r.program))];
  const totals = programs.map((program) => {
    const records = all.filter((r) => r.program === program);
    const terms = [...new Set(records.map((r) => r.semester))].sort((a, b) => a - b);
    return {
      program,
      ...average(records),
      terms: terms.map((semester) => ({
        semester,
        ...average(records.filter((r) => r.semester === semester)),
      })),
    };
  });
  return {
    ...pageOf(rows, query),
    ...(attendance && calendar ? { calendar: await attendanceCalendar(student, rows) } : {}),
    policy,
    programs,
    totals: attendance ? [] : totals,
    low: all.filter((r) => r.low).length,
  };
}
export async function history(actor, query) {
  const filter = { course: query.course };
  if (actor.role === "student") filter.student = actor._id;
  else await target("courses", query.course, actor);
  if (query.q) filter.date = literal(query.q);
  if (query.filter) filter.status = query.filter;
  const rows = await Attendance.aggregate([
    { $match: { ...filter, course: new Types.ObjectId(query.course) } },
    {
      $group: {
        _id: { date: "$date", period: "$period" },
        present: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ["$status", "Absent"] }, 1, 0] } },
        excused: { $sum: { $cond: [{ $eq: ["$status", "Excused"] }, 1, 0] } },
      },
    },
    {
      $project: {
        _id: 0,
        date: "$_id.date",
        period: "$_id.period",
        present: 1,
        absent: 1,
        excused: 1,
      },
    },
  ]);
  return pageOf(
    rows.map((r) => ({ ...r, _id: r.date + "-" + r.period })),
    query,
  );
}
export function upcomingSlot(day, start, now = Date.now()) {
  const ist = new Date(now + 19800000);
  const offset = (day - (ist.getUTCDay() || 7) + 7) % 7;
  for (let i = offset; i < 90; i += 7) {
    const date = new Date(ist.getTime() + i * 86400000).toISOString().slice(0, 10);
    if (working(date) && Date.parse(date + "T" + start + ":00+05:30") >= now) return date;
  }
  return null;
}
export async function weekly(actor, query) {
  const allowed = await Course.find({
    ...Object.fromEntries(
      ["section", "batch", "semester"].filter((k) => query[k]).map((k) => [k, query[k]]),
    ),
    $and: [
      query.asOf && actor.role === "student"
        ? await pastStudentScope(actor, query.asOf)
        : await scope(actor, "courses"),
    ],
  })
    .populate("faculty", "name")
    .populate("program", "code")
    .lean();
  const courses = new Map(
    allowed
      .filter((c) => !query.program || c.program?.code === query.program)
      .map((c) => [String(c._id), c]),
  );
  const filter = { course: { $in: [...courses.keys()] } };
  if (query.day) filter.day = query.day;
  if (query.course)
    filter.course = {
      $in: courses.has(query.course) ? [query.course] : [],
    };
  const slots = query.asOf
    ? (await slotsAt(filter.course.$in, query.asOf)).filter(
        (s) => !query.day || s.day === query.day,
      )
    : await Slot.find(filter).lean();
  const search = literal(query.q);
  const rows = slots
    .map((s) => {
      const c = courses.get(String(s.course));
      return {
        _id: s._id,
        version: s.__v,
        course: s.course,
        name: c.name,
        code: c.code,
        faculty: c.faculty.name,
        group: [c.program.code, c.batch, "S" + c.semester, c.section].join(" · "),
        day: s.day,
        start: s.start,
        end: s.end,
        room: s.room,
        week: s.day + " " + s.start,
      };
    })
    .filter((r) => search.test([r.name, r.code, r.room, r.faculty, r.group].join(" ")));
  const page = pageOf(rows, query);
  if (query.asOf) return { ...page, asOf: query.asOf };
  const now = Date.now();
  const move =
    actor.role === "student"
      ? await SectionMove.findOne({ student: actor._id, status: "Scheduled" })
          .select("effective section -_id")
          .lean()
      : null;
  if (move) page.transfer = move;
  for (const row of page.items) {
    row.nextDate = upcomingSlot(row.day, row.start, now);
    if (move && row.nextDate >= move.effective) {
      row.nextDate = null;
      row.endsBeforeTransfer = true;
    }
  }
  const upcoming = page.items.filter((r) => r.nextDate);
  if (upcoming.length) {
    const covers = await Lecture.find({
      $or: upcoming.map((r) => ({ slot: r._id, date: r.nextDate })),
    })
      .select("slot instructor teacher")
      .populate("instructor", "name")
      .lean();
    for (const row of upcoming) {
      const cover = covers.find((c) => String(c.slot) === String(row._id));
      if (cover?.instructor && String(cover.instructor._id) !== String(cover.teacher))
        row.substitute = cover.instructor.name;
    }
  }
  return page;
}
export async function schedule(actor, data, id, remove = false) {
  return mutate(async () => {
    const snapshot = (s, c) => ({
      slot: s._id,
      course: s.course,
      day: s.day,
      start: s.start,
      end: s.end,
      room: s.room,
      label: c.code + " · " + c.section,
    });
    const entries = [];
    const record = (kind, department) =>
      Release.create({ kind, author: actor._id, department, entries, status: "Recorded" });
    const slot = id ? await Slot.findById(id) : null;
    if (id && !slot) fail(404, "Class unavailable.");
    if (slot) {
      const old = await target("courses", slot.course, actor);
      entries.push(snapshot(slot, old));
      if (slot.__v !== data.version) fail(409, "This class changed. Refresh and try again.");
      await protectCover(slot._id);
      if (remove) {
        await record("Removed", old.department);
        await slot.deleteOne();
        return { id };
      }
    }
    const { course, day, start, end, room } = data;
    if (!active().workingDays.includes(day)) fail(400, "Choose an academic working day.");
    const c = await target("courses", course, actor);
    await protectCover(null, c.faculty, day, start, end);
    const conflicts = await Slot.find({
      day,
      start: { $lt: end },
      end: { $gt: start },
      ...(id ? { _id: { $ne: id } } : {}),
    }).populate("course", "faculty program batch semester section");
    for (const other of conflicts) {
      if (other.room === room) fail(409, "This room is already booked at that time.");
      if (other.course.faculty.equals(c.faculty))
        fail(409, "This teacher has another class at that time.");
      if (
        other.course.program.equals(c.program) &&
        other.course.batch === c.batch &&
        other.course.semester === c.semester &&
        other.course.section === c.section
      )
        fail(409, "This section already has a class at that time.");
    }
    const saved = await (slot || new Slot())
      .set({ course, day, start, end, room, updatedBy: actor._id })
      .save();
    entries.push(snapshot(saved, c));
    await record(slot ? "Edited" : "Added", c.department);
    return { id: saved.id };
  });
}
