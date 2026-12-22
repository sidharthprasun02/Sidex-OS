import { identityFor } from "./identity.js";
import { working } from "../config/rules.js";
import { Enrollment, Course } from "../models/Academic.js";
import { Slot } from "../models/Teaching.js";
import { Assignment, Submission } from "../models/Operations.js";
import { summaries, transcript } from "./teaching.js";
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

export async function studentDay(user, ids) {
  const date = today(),
    student = user._id,
    course = { $in: ids };
  const [enrollment, classes, courses, summary, submitted] = await Promise.all([
    enrollmentFor(user),
    Slot.find({ course, day: new Date(date).getUTCDay() || 7 })
      .select("course start end room")
      .sort({ start: 1 })
      .populate({
        path: "course",
        select: "name code faculty",
        populate: { path: "faculty", select: "name" },
      })
      .lean(),
    Course.find({ _id: course }).select("name code").sort({ code: 1 }).lean(),
    summaries({ student, course }, "course"),
    Submission.distinct("assignment", { student, revision: { $ne: true } }),
  ]);
  const pending = {
    course,
    "exemptions.student": { $ne: student },
    $or: [{ opens: null }, { opens: { $lte: date } }],
    due: { $gte: date },
    _id: { $nin: submitted },
  };
  const [due, tasks] = await Promise.all([
    Assignment.countDocuments(pending),
    Assignment.find(pending)
      .select("title due course")
      .sort({ due: 1, _id: 1 })
      .limit(4)
      .populate("course", "code")
      .lean(),
  ]);
  return {
    date,
    enrollment,
    classes: working(date) ? classes : [],
    due,
    tasks,
    minimum: policy.attendanceMinimum,
    attendance: courses.map((c) => ({ ...c, ...summary(c._id) })),
  };
}
