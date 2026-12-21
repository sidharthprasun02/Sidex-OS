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
    Assignment.find({ course: course._id }).select("maximum due").lean(),
    attendanceTrend(course._id, ids),
  ]);
  const lookup = new Map(marks.map((m) => [String(m.student), m]));
  const maximum = new Map(tasks.map((t) => [String(t._id), t.maximum]));
  const past = new Set(tasks.filter((t) => t.due < date).map((t) => String(t._id)));
  const work = await Submission.find({
    student: { $in: ids },
    assignment: { $in: tasks.map((t) => t._id) },
  })
    .select("student assignment score")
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
        overdue: past.size,
        values: [],
      };
    s.submitted++;
    if (past.has(String(w.assignment))) s.overdue--;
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
    return {
      _id: student._id,
      name: student.name,
      rollNumber,
      ...attendance(student._id),
      ...grade(lookup.get(String(student._id))),
      submitted: s?.submitted || 0,
      reviewed: s?.reviewed || 0,
      overdue: s?.overdue ?? past.size,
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
    "Missing work": (r) => r.submitted < tasks.length,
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

export async function fillAttendance(actor, { course, date, period, status }) {
  return mutate(async () => {
    const subject = await target("courses", course, actor);
    const roster = await Enrollment.distinct("student", cohort(subject));
    const existing = new Set(
      (await Attendance.distinct("student", { course, date, period })).map(String),
    );
    const missing = roster.filter((s) => !existing.has(String(s)));
    if (!missing.length) fail(409, "There are no unmarked students for this period.");
    await Attendance.insertMany(
      missing.map((student) => ({ student, course, date, period, status, updatedBy: actor._id })),
    );
    return { id: course, saved: missing.length };
  });
}
