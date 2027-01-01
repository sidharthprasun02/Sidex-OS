import { batch } from "../utils/coalesce.js";
import { attendanceSummary } from "../config/grading.js";
import { identityFor } from "./identity.js";
import { working } from "../config/rules.js";
import { Enrollment } from "../models/Academic.js";
import { Slot, Attendance } from "../models/Teaching.js";
import { Assignment, Submission } from "../models/Operations.js";
import { transcript } from "./teaching.js";
import { policy } from "../config/grading.js";
import { today } from "./operations.js";

function enrollmentFor(user) {
  return Enrollment.findOne({ student: user._id })
    .select("rollNumber program section batch semester")
    .populate("program", "code name")
    .lean();
}
export async function documents(user) {
  const [enrollment, report] = await Promise.all([
    enrollmentFor(user),
    transcript(user, "marks", {
      page: 1,
      size: Number.MAX_SAFE_INTEGER,
      q: "",
      sort: "code",
      order: "asc",
    }),
  ]);
  return {
    name: user.name,
    enrollment,
    issued: today(),
    identity: enrollment ? await identityFor(user) : null,
    courses: report.items,
    programs: report.totals,
    policy,
  };
}

const schedule = batch(async (jobs) => {
  const students = jobs.map((j) => j.student);
  const course = {
    $in: [...new Map(jobs.flatMap((j) => j.ids.map((id) => [String(id), id]))).values()],
  };
  const date = jobs[0].date;
  const [profiles, classes, counts, submitted, assignments] = await Promise.all([
    Enrollment.find({ student: { $in: students } })
      .select("student rollNumber program section batch semester")
      .populate("program", "code name")
      .lean(),
    Slot.find({ course, day: new Date(date).getUTCDay() || 7 })
      .select("course start end room")
      .sort({ start: 1 })
      .populate({
        path: "course",
        select: "name code faculty",
        populate: { path: "faculty", select: "name" },
      })
      .lean(),
    Attendance.aggregate([
      { $match: { student: { $in: students }, course } },
      {
        $group: {
          _id: { student: "$student", course: "$course", status: "$status" },
          n: { $sum: 1 },
        },
      },
    ]),
    Submission.find({ student: { $in: students }, revision: { $ne: true } })
      .select("student assignment")
      .lean(),
    Assignment.find({
      course,
      $or: [{ opens: null }, { opens: { $lte: date } }],
      due: { $gte: date },
    })
      .select("title due course exemptions.student")
      .sort({ due: 1, _id: 1 })
      .populate("course", "code")
      .lean(),
  ]);
  const profilesByStudent = new Map(profiles.map((p) => [String(p.student), p]));
  const done = new Set(submitted.map((r) => r.student + ":" + r.assignment));
  const byCourse = new Map();
  for (const { _id, n } of counts) {
    const key = _id.student + ":" + _id.course;
    if (!byCourse.has(key)) byCourse.set(key, {});
    byCourse.get(key)[_id.status] = n;
  }
  return jobs.map(({ student, ids, courses }) => {
    const allowed = new Set(ids.map(String));
    const owns = (c) => c && allowed.has(String(c._id));
    const profile = profilesByStudent.get(String(student));
    const enrollment = profile ? { ...profile } : null;
    if (enrollment) delete enrollment.student;
    const pending = assignments.filter(
      (a) =>
        owns(a.course) &&
        !done.has(student + ":" + a._id) &&
        !a.exemptions?.some((e) => e.student.equals(student)),
    );
    return {
      date,
      enrollment,
      classes: classes.filter((s) => owns(s.course)),
      due: pending.length,
      tasks: pending
        .slice(0, 4)
        .map(({ _id, title, due, course }) => ({ _id, title, due, course })),
      attendance: courses
        .filter(owns)
        .map(({ _id, code, name }) => ({
          _id,
          code,
          name,
          ...attendanceSummary(byCourse.get(student + ":" + _id)),
        })),
    };
  });
});
export async function studentDay(user, courses) {
  const ids = courses.map((c) => c._id);
  const date = today();
  const day = await schedule({ student: user._id, ids, date, courses });
  if (day.date !== date) return studentDay(user, courses);
  return { ...day, classes: working(date) ? day.classes : [], minimum: policy.attendanceMinimum };
}
