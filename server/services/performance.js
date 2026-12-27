import { registerScope, guardRegister, conflict } from "./registerClock.js";
import { Enrollment } from "../models/Academic.js";
import { Assignment, Submission } from "../models/Operations.js";
import { Attendance, Mark } from "../models/Teaching.js";
import { target, mutate } from "./registrar.js";
import { pageOf, cohort, summaries } from "./teaching.js";
import { grade, policy } from "../config/grading.js";
import { fail } from "../utils/http.js";
import { forecast, describe, attendanceTrend, fitScores } from "./analytics.js";
import { today } from "./operations.js";

export async function performance(actor, query) {
  const course = await target("courses", query.course, actor);
  const personal = actor.role === "student";
  const scope = personal ? { student: actor._id } : {};
  const where = { course: course._id, ...scope };
  const date = today();
  const students = await Enrollment.find({ ...cohort(course), ...scope })
    .populate("student", "name")
    .lean();
  const ids = students.map((r) => r.student._id);
  const [marks, attendance, tasks, trend] = await Promise.all([
    Mark.find({ ...where, student: { $in: ids }, withheld: { $ne: true } })
      .select("student internal external scale")
      .lean(),
    summaries({ ...where, student: { $in: ids } }, "student"),
    Assignment.find({ course: course._id }).select("maximum due opens exemptions.student").lean(),
    attendanceTrend(course._id, ids),
  ]);
  const lookup = new Map(marks.map((m) => [String(m.student), m]));
  const maximum = new Map(tasks.map((t) => [String(t._id), t.maximum]));

  const work = await Submission.find({
    student: { $in: ids },
    assignment: { $in: tasks.map((t) => t._id) },
  })
    .select("student assignment score revision late")
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const scores = new Map();
  for (const w of work) {
    const key = String(w.student),
      s = scores.get(key) || {
        submitted: 0,
        reviewed: 0,
        points: 0,
        possible: 0,
        done: new Set(),
        late: 0,
        values: [],
      };
    if (w.revision) continue;
    s.submitted++;
    s.done.add(String(w.assignment));
    if (w.late) s.late++;
    if (w.score != null) {
      s.values.push((w.score * 100) / maximum.get(String(w.assignment)));
      s.reviewed++;
      s.points += w.score;
      s.possible += maximum.get(String(w.assignment));
    }
    scores.set(key, s);
  }
  const rows = students.map(({ student, rollNumber }) => {
    const s = scores.get(String(student._id));
    const eligible = tasks.filter(
      (t) => !t.exemptions?.some((x) => String(x.student) === String(student._id)),
    );
    const active = eligible.filter((t) => !t.opens || t.opens <= date);
    const missing = active.filter((t) => !s?.done.has(String(t._id)));
    const overdue = missing.filter((t) => t.due < date).length;
    const dueCount = active.filter((t) => t.due < date).length;
    return {
      _id: student._id,
      name: student.name,
      rollNumber,
      ...attendance(student._id),
      ...grade(lookup.get(String(student._id))),
      submitted: s?.submitted || 0,
      reviewed: s?.reviewed || 0,
      overdue,
      open: missing.length - overdue,
      upcoming: eligible.length - active.length,
      exempt: tasks.length - eligible.length,
      late: s?.late || 0,
      dueCount,
      progress: dueCount ? Math.round((100 * (dueCount - overdue)) / dueCount) : null,
      ...forecast(s?.values || []),
      model: fitScores(s?.values || []),
      coursework: s?.possible ? Math.round((s.points * 100) / s.possible) : null,
    };
  });
  const graded = rows.filter((r) => r.total !== null);
  const stats = {
    ...describe(rows),
    trend,
    bands: (marks[0]?.scale?.bands || policy.bands).map(([, letter]) => ({
      letter,
      count: graded.filter((r) => r.letter === letter).length,
    })),
    pending: rows.length - graded.length,
    students: rows.length,
    low: rows.filter((r) => r.low).length,
    mean: graded.length
      ? Math.round(graded.reduce((a, r) => a + r.total, 0) / graded.length)
      : null,
    failed: graded.filter((r) => r.points === 0).length,
    tasks: tasks.length,
  };
  const match = {
    "Low attendance": (r) => r.low,
    "Missing work": (r) => r.overdue > 0,
    Failing: (r) => r.points === 0,
    "Pending marks": (r) => r.total === null,
    "Overdue work": (r) => r.overdue > 0,
    "Declining scores": (r) => r.delta !== null && r.delta < 0,
  };
  const filtered = rows.filter(
    (r) =>
      (!query.filter || match[query.filter](r)) &&
      (r.name + " " + r.rollNumber).toLowerCase().includes(query.q.toLowerCase()),
  );
  const page =
    query.report === "all" ? { ...query, page: 1, size: Math.max(1, filtered.length) } : query;
  return {
    ...pageOf(filtered, page),
    stats,
    minimum: policy.attendanceMinimum,
    asOf: date,
    course: {
      code: course.code,
      name: course.name,
      batch: course.batch,
      semester: course.semester,
      section: course.section,
    },
  };
}

import { attendanceCourse } from "./lectures.js";
export async function fillAttendance(actor, { course, date, period, status }) {
  return mutate(async () => {
    const subject = await attendanceCourse(actor, { course, date, period });
    const roster = await Enrollment.distinct("student", await registerScope(subject, date, period));
    const existing = new Set(
      (await Attendance.distinct("student", { course, date, period })).map(String),
    );
    const missing = roster.filter((s) => !existing.has(String(s)));
    if (!missing.length) fail(409, "There are no unmarked students for this period.");
    const finish = await guardRegister(
      actor,
      subject,
      { course, date, period },
      missing.map((student) => ({ student, status })),
      [],
    );
    const saved = await Attendance.insertMany(
      missing.map((student) => ({ student, course, date, period, status, updatedBy: actor._id })),
    );
    if (saved.length !== missing.length) conflict();
    await finish();
    return { id: course, saved: missing.length };
  });
}
