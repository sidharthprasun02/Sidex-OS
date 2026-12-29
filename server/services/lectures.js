import { overdueKeys, registerKey } from "./unmarked.js";
import { working } from "../config/rules.js";
import { Lecture } from "../models/Lecture.js";
import { Course, Department } from "../models/Academic.js";
import { RegisterClock, Attendance, Slot, Exam, Supplement } from "../models/Teaching.js";
import { StaffLeave } from "../models/Institution.js";
import { User } from "../models/User.js";
import { rowScope } from "../middleware/auth.js";
import { fail } from "../utils/http.js";
import { target, mutate } from "./registrar.js";
import { today } from "./operations.js";
import { pageOf } from "./teaching.js";
const dayOf = (date) => new Date(date).getUTCDay() || 7;
const shift = (date, n) => new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
const same = (a, b) => String(a) === String(b);
const leave = (employee, date) => ({
  employee,
  status: "Approved",
  start: { $lte: date },
  end: { $gte: date },
});
const instant = (date, time) => Date.parse(date + "T" + time + ":00+05:30");
const effective = (s) => new Date(+s.updatedAt + 19800000).toISOString().slice(0, 10);
function snapshot(slot, c, date) {
  return {
    slot: slot._id,
    course: c._id,
    department: c.department,
    teacher: c.faculty,
    instructor: c.faculty,
    date,
    day: slot.day,
    start: slot.start,
    end: slot.end,
    room: slot.room,
    code: c.code,
    section: c.section,
  };
}
export async function register(actor, p) {
  const start = shift(p.date, 1 - dayOf(p.date)),
    end = shift(start, 6);
  const faculty = actor.role === "faculty",
    scope = rowScope(actor, "courses");
  const saved = await Lecture.find({
    date: { $gte: start, $lte: end },
    ...(faculty ? { $or: [{ teacher: actor._id }, { instructor: actor._id }] } : scope),
  }).lean();
  const courses = await Course.find(scope).select("faculty department section code").lean();
  const byId = new Map(courses.map((c) => [String(c._id), c]));
  const slots = await Slot.find({ course: { $in: courses.map((c) => c._id) } }).lean();
  const entries = new Map(saved.map((r) => [String(r.slot) + "|" + r.date, r]));
  for (const s of slots) {
    const date = shift(start, s.day - 1),
      key = s._id + "|" + date;
    if (working(date) && date >= effective(s) && !entries.has(key))
      entries.set(key, snapshot(s, byId.get(String(s.course)), date));
  }
  const records = [...entries.values()];
  const overdue = await overdueKeys(records);
  const ids = records.flatMap((r) => [r.teacher, r.instructor]);
  const users = await User.find({ _id: { $in: ids } })
    .select("name")
    .lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  const departments = await Department.find({ _id: { $in: records.map((r) => r.department) } })
    .select("code")
    .lean();
  const codes = new Map(departments.map((d) => [String(d._id), d.code]));
  const absences = await StaffLeave.find({
    employee: { $in: ids },
    status: "Approved",
    start: { $lte: end },
    end: { $gte: start },
  })
    .select("employee start end")
    .lean();
  const rows = records
    .map((r) => {
      const substitute = !same(r.teacher, r.instructor);
      const absent = absences.some(
        (a) => same(a.employee, r.instructor) && a.start <= r.date && a.end >= r.date,
      );
      const status = r.completedAt
        ? "Completed"
        : absent
          ? "Uncovered"
          : substitute
            ? "Covered"
            : "Scheduled";
      return {
        _id: r.slot,
        course: r.course,
        period: r.period,
        unmarked: overdue.has(registerKey(r)),
        canMark:
          faculty &&
          !!r.period &&
          same(r.instructor, actor._id) &&
          !absent &&
          instant(r.date, r.start) <= Date.now(),
        version: r.__v ?? null,
        date: r.date,
        start: r.start,
        end: r.end,
        when: r.date + " " + r.start,
        room: r.room,
        code: r.code,
        section: r.section,
        department: codes.get(String(r.department)),
        teacher: names.get(String(r.teacher)),
        instructor: names.get(String(r.instructor)),
        substitute,
        topic: r.topic,
        status,
        assignable: !faculty && !r.completedAt && instant(r.date, r.end) > Date.now(),
        canComplete:
          faculty &&
          same(r.instructor, actor._id) &&
          !absent &&
          !r.completedAt &&
          instant(r.date, r.start) <= Date.now(),
      };
    })
    .filter(
      (r) =>
        (!p.filter || r.status === p.filter || (p.filter === "Unmarked" && r.unmarked)) &&
        [r.department, r.code, r.teacher, r.instructor, r.section, r.room, r.topic, r.date]
          .join(" ")
          .toLowerCase()
          .includes(p.q.toLowerCase()),
    );
  const completed = rows.filter((r) => r.status === "Completed").length;
  const uncovered = rows.filter((r) => r.status === "Uncovered").length;
  const due = rows.filter(
    (r) => instant(r.date, r.end) <= Date.now() || r.status === "Completed",
  ).length;
  return {
    ...pageOf(rows, p),
    start,
    end,
    completed,
    uncovered,
    unmarked: rows.filter((r) => r.unmarked).length,
    due,
    ...(p.report ? { report: rows } : {}),
  };
}
export function updateLecture(actor, p, assign) {
  return mutate(async () => {
    const s = await Slot.findById(p.slot);
    if (!s || s.day !== dayOf(p.date)) fail(404, "Class unavailable.");
    const c = await Course.findOne({
      _id: s.course,
      ...(assign ? rowScope(actor, "courses") : {}),
    });
    if (!c) fail(404, "Class unavailable.");
    const existing = await Lecture.findOne({ slot: p.slot, date: p.date });
    if (!existing && p.date < effective(s)) fail(409, "Date precedes this timetable period.");
    if (!existing && !working(p.date)) fail(400, "Not a working day.");
    const row = existing || new Lecture(snapshot(s, c, p.date));
    if (!assign && !same(row.instructor, actor._id))
      fail(403, "Only the assigned teacher can record this lecture.");
    if ((existing?.__v ?? null) !== p.version || row.completedAt)
      fail(409, "Lecture changed. Refresh the register.");
    if (assign) {
      if (instant(p.date, s.end) <= Date.now()) fail(409, "This period has ended.");
      const period = p.period ?? row.period;
      if (row.period && period !== row.period)
        fail(409, "Remove the previous assignment before changing the period.");
      if (period) {
        const key = { course: c._id, date: p.date, period };
        if (await Lecture.exists({ ...key, slot: { $ne: s._id } }))
          fail(409, "This register already belongs to another lecture.");
        if ((await RegisterClock.exists(key)) || (await Attendance.exists(key)))
          fail(409, "Attendance has started. This assignment is fixed.");
        row.period = period;
      }
      if (!p.email) {
        if (!existing) fail(409, "No cover to remove.");
        await existing.deleteOne();
        return { id: existing.id };
      }
      const person = await User.findOne({
        email: p.email,
        active: true,
        role: "faculty",
        department: c.department,
      });
      if (!person || same(person._id, c.faculty))
        fail(400, "Choose another active faculty member in this department.");
      const teacher = person._id;
      const overlap = { start: { $lt: s.end }, end: { $gt: s.start } };
      const courses = await Course.distinct("_id", { faculty: teacher });
      if (
        (await StaffLeave.exists(leave(teacher, p.date))) ||
        (await Slot.exists({ course: { $in: courses }, day: s.day, ...overlap })) ||
        (
          await Promise.all(
            [Exam, Supplement].map((Model) =>
              Model.exists({
                date: p.date,
                ...overlap,
                $or: [{ invigilator: teacher }, { course: { $in: courses } }],
              }),
            ),
          )
        ).some(Boolean) ||
        (await Lecture.exists({
          date: p.date,
          slot: { $ne: s._id },
          instructor: teacher,
          ...overlap,
        }))
      )
        fail(409, "Faculty member is on leave or already booked.");
      row.instructor = teacher;
    } else {
      if (instant(p.date, s.start) > Date.now()) fail(409, "The lecture has not started.");
      if (await StaffLeave.exists(leave(actor._id, p.date)))
        fail(409, "Approved leave covers this date.");
      if (p.period) {
        if (row.period && p.period !== row.period)
          fail(409, "The assigned attendance period cannot change.");
        const key = { course: c._id, date: p.date, period: p.period };
        if (await Lecture.exists({ ...key, slot: { $ne: s._id } }))
          fail(409, "Period already linked to another class.");
        const clock = await RegisterClock.findOne(key);
        if (clock && !same(clock.teacher, actor._id))
          fail(409, "Register assigned to another instructor.");
        row.period = p.period;
      }
      row.topic = p.topic;
      row.completedAt = new Date();
    }
    row.updatedBy = actor._id;
    await row.save();
    return { id: row.id };
  });
}
export async function protectCover(slot, faculty, day, start, end) {
  const pending = { date: { $gte: today() }, completedAt: null };
  if (slot && (await Lecture.exists({ ...pending, slot })))
    fail(409, "Remove upcoming substitute assignments before changing the period.");
  if (
    faculty &&
    (await Lecture.exists({
      ...pending,
      instructor: faculty,
      day,
      start: { $lt: end },
      end: { $gt: start },
    }))
  )
    fail(409, "This teacher has a substitute assignment at that time.");
}

export async function attendanceCourse(actor, { course, date, period }) {
  if (actor.role === "faculty") {
    const lecture = await Lecture.findOne({ course, date, period }).lean();
    if (lecture) {
      if (
        !same(actor._id, lecture.instructor) ||
        !same(actor.department, lecture.department) ||
        instant(date, lecture.start) > Date.now() ||
        (await StaffLeave.exists(leave(actor._id, date)))
      )
        fail(403, "Only the assigned instructor may access this period after it starts.");
      const subject = await Course.findOne({
        _id: course,
        department: lecture.department,
        faculty: lecture.teacher,
      });
      if (!subject) fail(404, "Class unavailable.");
      return subject;
    }
  }
  return target("courses", course, actor);
}
