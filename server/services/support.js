import { Course, Enrollment } from "../models/Academic.js";
import { Attendance } from "../models/Teaching.js";
import { Feedback } from "../models/Support.js";
import { scope } from "./registrar.js";
import { group } from "./planner.js";
import { attendanceSummary, policy } from "../config/grading.js";
export async function attendanceReport(actor) {
  const courses = await Course.find(await scope(actor, "courses")).lean();
  const byId = new Map(courses.map((c) => [String(c._id), c]));
  const totals = await Attendance.aggregate([
    {
      $match: {
        course: { $in: courses.map((c) => c._id) },
        status: { $in: ["Present", "Absent"] },
      },
    },
    {
      $group: {
        _id: { course: "$course", student: "$student" },
        held: { $sum: 1 },
        present: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] } },
      },
    },
  ]);
  const students = await Enrollment.find({ student: { $in: totals.map((t) => t._id.student) } })
    .populate("student", "name")
    .lean();
  const roster = new Map(students.filter((s) => s.student).map((s) => [String(s.student._id), s]));
  const items = [],
    byStudent = new Set();
  let present = 0,
    held = 0,
    records = 0;
  const minimum = policy.attendanceMinimum;
  for (const t of totals) {
    const c = byId.get(String(t._id.course)),
      s = roster.get(String(t._id.student));
    if (!c || !s || group(c) !== group(s)) continue;
    present += t.present;
    held += t.held;
    records++;
    const summary = attendanceSummary({ Present: t.present, Absent: t.held - t.present });
    if (!summary.low) continue;
    byStudent.add(String(s.student._id));
    items.push({
      _id: c._id + "-" + s.student._id,
      name: s.student.name,
      roll: s.rollNumber,
      code: c.code,
      section: c.section,
      ...summary,
      needed:
        minimum === 100 ? null : Math.ceil((minimum * t.held - 100 * t.present) / (100 - minimum)),
    });
  }
  return {
    items,
    stats: {
      courses: courses.length,
      records,
      students: byStudent.size,
      low: items.length,
      minimum,
      attendance: held ? Number(((100 * present) / held).toFixed(1)) : null,
    },
  };
}
export async function evaluations(actor) {
  const courses = await Course.find(await scope(actor, "courses"))
    .populate("faculty", "name")
    .lean();
  const student = actor.role === "student";
  const match = {
    course: { $in: courses.map((c) => c._id) },
    ...(student ? { student: actor._id } : {}),
  };
  const ratings = await Feedback.aggregate([
    { $match: match },
    {
      $group: {
        _id: { course: "$course", faculty: "$faculty" },
        count: { $sum: 1 },
        clarity: { $avg: "$clarity" },
        support: { $avg: "$support" },
      },
    },
  ]);
  const map = new Map(ratings.map((r) => [r._id.course + "/" + r._id.faculty, r]));
  return courses
    .filter((c) => c.faculty)
    .map((c) => {
      const r = map.get(c._id + "/" + c.faculty._id);
      const row = {
        _id: c._id,
        code: c.code,
        name: c.faculty.name,
        section: c.section,
        subject: c.name,
      };
      if (student) return { ...row, faculty: c.faculty._id, stage: r ? "Submitted" : "Pending" };
      if (!r || r.count < 3) return { ...row, stage: "Waiting" };
      return {
        ...row,
        stage: "Available",
        count: r.count,
        clarity: r.clarity.toFixed(1),
        support: r.support.toFixed(1),
      };
    });
}
