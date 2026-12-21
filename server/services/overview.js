import { collections } from "./finance.js";
import { can } from "../config/permissions.js";
import { studentDay } from "./student.js";
import { Allocation, Facility } from "../models/Campus.js";
import { Admission } from "../models/Registry.js";
import { Session } from "../models/Session.js";
import { Slot } from "../models/Teaching.js";
import { Opening, Application } from "../models/Careers.js";
import { AcademicTerm, Enrollment } from "../models/Academic.js";
import { User } from "../models/User.js";
import { policy } from "../config/grading.js";
import { Assignment, Invoice, Notice, Submission } from "../models/Operations.js";
import { Attendance, Mark } from "../models/Teaching.js";
import { courseIds, feeScope, noticesFor, today } from "./operations.js";
export async function overview(user) {
  const metrics = {},
    charts = [];
  const allowed = (resource) => can(user.role, resource, "read");
  const student = user.role === "student";
  const counters = {};
  const now = today();
  if (allowed("settings"))
    counters["Unexpired sessions"] = Session.countDocuments({ expiresAt: { $gt: new Date() } });
  if (allowed("administration")) {
    counters["Admissions to review"] = Admission.countDocuments({
      status: { $in: ["Submitted", "Reviewing"] },
    });
    counters["Hostel beds used"] = Facility.aggregate([
      { $match: { kind: "Hostel", archived: false } },
      { $group: { _id: null, used: { $sum: "$used" }, capacity: { $sum: "$capacity" } } },
    ]).then(([beds]) => (beds ? beds.used + " / " + beds.capacity : "—"));
  }
  if (allowed("careers")) {
    counters["Open positions"] = Opening.countDocuments({
      closed: false,
      deadline: { $gte: now },
    });
    const match = student ? { student: user._id } : {};
    counters["Pending offers"] = Application.countDocuments({ ...match, status: "Offered" });
    if (!student) counters["New applications"] = Application.countDocuments({ status: "Applied" });
  }
  if (allowed("campus")) {
    const scope = student ? { student: user._id } : {};
    counters["Service requests"] = Allocation.countDocuments({ ...scope, status: "Pending" });
    counters["Overdue allocations"] = Allocation.countDocuments({
      ...scope,
      status: "Active",
      due: { $lt: now },
    });
  }
  let deadlines = [],
    day;
  if (allowed("administration")) {
    counters.Enrollments = Enrollment.countDocuments();
    counters["Active faculty"] = User.countDocuments({ role: "faculty", active: true });
    counters["First login pending"] = User.countDocuments({
      active: true,
      mustChangePassword: true,
    });
  }
  const [currentTerm, ...counts] = await Promise.all([
    allowed("administration")
      ? AcademicTerm.findOne({ start: { $lte: now }, end: { $gte: now } }).lean()
      : undefined,
    ...Object.values(counters),
  ]);
  Object.keys(counters).forEach((key, i) => {
    metrics[key] = counts[i];
  });
  if (allowed("assignments")) {
    const ids = await courseIds(user);
    const records = student ? { student: user._id } : { course: { $in: ids } };
    metrics["Courses"] = ids.length;
    if (user.role === "faculty") {
      const slots = await Slot.find({ course: { $in: ids } })
        .select("course day start end room")
        .sort({ start: 1 })
        .populate("course", "code name")
        .lean();
      day = { date: now, classes: slots.filter((s) => s.day === (new Date(now).getUTCDay() || 7)) };
      metrics["Weekly periods"] = slots.length;
    }
    if (allowed("performance")) {
      deadlines = await Assignment.find({ course: { $in: ids }, due: { $gte: today() } })
        .sort({ due: 1, _id: 1 })
        .limit(5)
        .select("title due course")
        .populate("course", "code section semester")
        .lean();
      const work = await Submission.aggregate([
        { $match: { assignment: { $in: deadlines.map((t) => t._id) } } },
        {
          $group: {
            _id: "$assignment",
            count: { $sum: 1 },
            reviewed: { $sum: { $cond: [{ $isNumber: "$score" }, 1, 0] } },
          },
        },
      ]);
      for (const task of deadlines) {
        const counts = work.find((w) => String(w._id) === String(task._id));
        task.pending = (counts?.count || 0) - (counts?.reviewed || 0);
      }
    }
    if (student) {
      day = await studentDay(user, ids);
      metrics["Due work"] = day.due;
    } else {
      const tasks = await Assignment.distinct("_id", { course: { $in: ids } });
      metrics["Awaiting review"] = await Submission.countDocuments({
        assignment: { $in: tasks },
        score: { $exists: false },
      });
    }
    const trendQuery = Attendance.aggregate([
      { $match: { ...records, status: { $in: ["Present", "Absent"] } } },
      {
        $group: {
          _id: "$date",
          value: { $avg: { $cond: [{ $eq: ["$status", "Present"] }, 100, 0] } },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 10 },
    ]);
    const marksQuery = Mark.aggregate([
      {
        $match: {
          ...records,
          ...(student ? { withheld: { $ne: true } } : {}),
          internal: { $type: "number" },
          external: { $type: "number" },
        },
      },
      {
        $group: {
          _id: null,
          pass: {
            $avg: {
              $cond: [
                { $gte: [{ $add: ["$internal", "$external"] }, policy.bands.at(-2)[0]] },
                100,
                0,
              ],
            },
          },
        },
      },
    ]);
    const [trend, [results]] = await Promise.all([trendQuery, marksQuery]);
    charts.push({
      title: "Attendance · last ten class dates",
      unit: "%",
      points: trend.reverse().map((r) => ({ name: r._id.slice(5), value: Math.round(r.value) })),
    });
    metrics["Pass rate"] = results ? Math.round(results.pass) + "%" : "—";
  }
  if (allowed("fees")) {
    const match = feeScope(user);
    const totals = Invoice.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
          paid: { $sum: "$paid" },
          aid: { $sum: "$aid" },
        },
      },
    ]);
    const [[sum], months, latest] = await Promise.all([
      totals,
      collections(match, 6),
      student ? [] : collections(match, 1, true),
    ]);
    const format = (n) => "₹" + (n / 100).toLocaleString("en-IN");
    if (!student) metrics["Net today"] = format(latest[0]?._id === now ? latest[0].collected : 0);
    metrics["Outstanding"] = format(sum ? sum.total - sum.paid - sum.aid : 0);
    metrics["Scholarships"] = format(sum?.aid || 0);
    metrics[student ? "Paid" : "Collected"] = format(sum?.paid || 0);
    charts.push({
      title: student ? "Payments by month" : "Fee collection by month",
      unit: "₹",
      points: months.reverse().map((r) => ({ name: r._id, value: r.collected / 100 })),
    });
  }
  metrics.Notices = await Notice.countDocuments(await noticesFor(user));
  return { metrics, charts, deadlines, currentTerm, day };
}
