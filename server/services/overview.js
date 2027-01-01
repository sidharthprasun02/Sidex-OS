import { ownedRows, currentCourses } from "./studentReads.js";
import { batch, together } from "../utils/coalesce.js";
import { enabled } from "../config/tenant.js";
import { collections } from "./finance.js";
import { can } from "../config/permissions.js";
import { studentDay } from "./student.js";
import { Allocation, Facility } from "../models/Campus.js";
import { Admission } from "../models/Registry.js";
import { Session } from "../models/Session.js";
import { Slot, Exam, Supplement } from "../models/Teaching.js";
import { transcript } from "./teaching.js";
import { Opening, Application } from "../models/Careers.js";
import { AcademicTerm, Enrollment, Program, Department } from "../models/Academic.js";
import { User } from "../models/User.js";
import { working } from "../config/rules.js";
import { policy } from "../config/grading.js";
import { Assignment, Invoice, Notice, Submission } from "../models/Operations.js";
import { Attendance, Mark } from "../models/Teaching.js";
import { courseIds, feeScope, noticesFor, today } from "./operations.js";
// Count a shared notice audience once. Authors also see their own active
// notices outside that audience, but never twice.
const moneyFormat = new Intl.NumberFormat("en-IN");
const studentNotices = batch(async (filters) => {
  if (filters.length === 1) return [await Notice.countDocuments(filters[0])];
  const grouped = new Map();
  filters.forEach(({ expires, $or: [{ author }, audience] }, index) => {
    const key = JSON.stringify([expires, audience]);
    if (!grouped.has(key)) grouped.set(key, { expires, audience, owners: [] });
    grouped.get(key).owners.push({ author, index });
  });
  const groups = [...grouped.values()];
  const facets = {};
  groups.forEach(({ expires, audience, owners }, i) => {
    facets["shared" + i] = [{ $match: { expires, ...audience } }, { $count: "n" }];
    facets["other" + i] = [
      { $match: { expires, author: { $in: owners.map((o) => o.author) }, $nor: [audience] } },
      { $group: { _id: "$author", n: { $sum: 1 } } },
    ];
  });
  const [counts] = await Notice.aggregate([
    {
      $match: {
        $or: groups.map(({ expires, audience, owners }) => ({
          expires,
          $or: [audience, { author: { $in: owners.map((o) => o.author) } }],
        })),
      },
    },
    { $facet: facets },
  ]);
  const results = [];
  groups.forEach(({ owners }, i) => {
    const own = new Map(counts["other" + i].map((row) => [String(row._id), row.n]));
    for (const { author, index } of owners)
      results[index] = (counts["shared" + i][0]?.n ?? 0) + (own.get(String(author)) ?? 0);
  });
  return results;
});
const exams = [Exam, Supplement].map((model) => ownedRows(model, "candidates.student"));
// Group counts only for the authenticated students in this tenant's current batch.
function studentCounts(model) {
  return batch(async (jobs) => {
    const groups = new Map(),
      answers = [];
    jobs.forEach(({ id, where }, i) => {
      const key = JSON.stringify(where);
      if (!groups.has(key)) groups.set(key, { where, entries: [] });
      groups.get(key).entries.push({ id, i });
    });
    await Promise.all(
      [...groups.values()].map(async ({ where, entries }) => {
        const counts = await model.aggregate([
          { $match: { ...where, student: { $in: entries.map((e) => e.id) } } },
          { $group: { _id: "$student", n: { $sum: 1 } } },
        ]);
        const lookup = new Map(counts.map((row) => [String(row._id), row.n]));
        for (const { id, i } of entries) answers[i] = lookup.get(String(id)) ?? 0;
      }),
    );
    return answers;
  });
}
const offers = studentCounts(Application),
  allocations = studentCounts(Allocation),
  trendsFor = ownedRows(Attendance),
  gradesFor = ownedRows(Mark),
  feesFor = ownedRows(Invoice);
const openings = together(() =>
  Opening.countDocuments({ closed: false, deadline: { $gte: today() } }),
);
const count = (load, user, where) => load({ id: user._id, where });
export async function upcomingForStudent(user) {
  const date = today();
  const groups = await Promise.all(
    exams.map((load) =>
      load(user._id, [
        { $match: { phase: "Scheduled", date: { $gte: date } } },
        {
          $facet: {
            count: [{ $count: "n" }],
            items: [
              { $sort: { date: 1, start: 1, _id: 1 } },
              { $limit: 5 },
              { $project: { title: 1, date: 1, start: 1, room: 1 } },
            ],
          },
        },
      ]),
    ),
  );
  const rows = groups.flat();
  return {
    count: rows.reduce((sum, r) => sum + (r.count[0]?.n ?? 0), 0),
    items: rows
      .flatMap((r) => r.items)
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      .slice(0, 5),
  };
}
export async function overview(user, studentSchedule) {
  const metrics = {},
    charts = [];
  const allowed = (resource) => enabled(resource) && can(user.role, resource, "read");
  const student = user.role === "student";
  const coursesPending = student && allowed("assignments") ? currentCourses(user._id) : null;
  const academic = coursesPending?.then(({ courses, enrollment }) => {
    return Promise.all([
      studentDay(user, courses, enrollment),
      transcript(
        user,
        "marks",
        { page: 1, size: 10000, q: "", sort: "code", order: "asc" },
        { scopedCourses: courses, program: enrollment?.program },
      ),
    ]);
  });
  const details = student
    ? Promise.all([
        coursesPending ? classStats(user, true) : null,
        allowed("fees") ? financeStats(user, true) : null,
        Promise.resolve(coursesPending)
          .then((rows) =>
            noticesFor(
              user,
              rows?.courses.map((c) => c._id),
              rows?.enrollment,
            ),
          )
          .then(studentNotices),
      ]).then(([stats, finance, notices]) => ({ stats, finance, notices }))
    : null;
  const counters = {};
  const now = today(),
    yesterday = new Date(Date.parse(now) - 86400000).toISOString().slice(0, 10),
    trends = {};
  if (student)
    counters["Upcoming exams"] = (studentSchedule ?? upcomingForStudent(user)).then((s) => s.count);
  if (user.role === "accountant") {
    for (const kind of ["Transfer", "Scholarship"]) {
      counters[kind + " requests"] = Invoice.aggregate([
        { $match: { requests: { $elemMatch: { kind, status: "Pending" } } } },
        { $unwind: "$requests" },
        { $match: { "requests.kind": kind, "requests.status": "Pending" } },
        { $count: "total" },
      ]).then(([row]) => row?.total ?? 0);
    }
  }
  if (allowed("settings")) {
    counters["Registered students"] = User.countDocuments({ role: "student" });
    counters["Active students"] = User.countDocuments({ role: "student", active: true });
    counters["Awaiting enrollment"] = User.aggregate([
      { $match: { role: "student", active: true } },
      {
        $lookup: {
          from: Enrollment.collection.name,
          localField: "_id",
          foreignField: "student",
          as: "enrollment",
        },
      },
      { $match: { "enrollment.0": { $exists: false } } },
      { $count: "total" },
    ]).then(([row]) => row?.total ?? 0);
    counters["Programs"] = Program.countDocuments();
    counters["Attendance today"] = Attendance.aggregate([
      { $match: { date: { $in: [now, yesterday] }, status: { $in: ["Present", "Absent"] } } },
      {
        $group: {
          _id: "$date",
          rate: { $avg: { $cond: [{ $eq: ["$status", "Present"] }, 100, 0] } },
        },
      },
    ]).then((rows) => {
      const rate = (d) => rows.find((r) => r._id === d)?.rate,
        a = rate(now),
        b = rate(yesterday);
      if (a != null && b != null)
        trends["Attendance today"] = (a >= b ? "+" : "") + (a - b).toFixed(1) + " pp vs yesterday";
      return a == null ? "—" : Math.round(a) + "%";
    });
  }
  if (allowed("settings"))
    counters["Unexpired sessions"] = Session.countDocuments({ expiresAt: { $gt: new Date() } });
  if (allowed("administration")) {
    counters["Admissions to review"] = Admission.countDocuments({
      status: { $in: ["Submitted", "Reviewing"] },
    });
    if (enabled("campus"))
      counters["Hostel beds used"] = Facility.aggregate([
        { $match: { kind: "Hostel", archived: false } },
        { $group: { _id: null, used: { $sum: "$used" }, capacity: { $sum: "$capacity" } } },
      ]).then(([beds]) => (beds ? beds.used + " / " + beds.capacity : "—"));
  }
  if (allowed("careers")) {
    counters["Open positions"] = openings();
    counters["Pending offers"] = student
      ? count(offers, user, { status: "Offered" })
      : Application.countDocuments({ status: "Offered" });
    if (!student) counters["New applications"] = Application.countDocuments({ status: "Applied" });
  }
  if (allowed("campus")) {
    const total = (where) =>
      student ? count(allocations, user, where) : Allocation.countDocuments(where);
    counters["Service requests"] = total({ status: "Pending" });
    counters["Overdue allocations"] = total({ status: "Active", due: { $lt: now } });
  }
  let results = [],
    deadlines = [],
    day;
  if (allowed("administration")) {
    counters.Enrollments = Enrollment.countDocuments();
    counters["Active faculty"] = User.countDocuments({ role: "faculty", active: true });
    counters["First login pending"] = User.countDocuments({
      active: true,
      mustChangePassword: true,
    });
  }
  if (allowed("administration")) {
    const since = new Date(Date.now() - 30 * 86400000);
    await Promise.all(
      [
        ["Active faculty", User, { role: "faculty", active: true }],
        ["Enrollments", Enrollment, {}],
        ["Programs", Program, {}],
      ].map(async ([key, Model, where]) => {
        if (key === "Programs" && !allowed("settings")) return;
        const added = await Model.countDocuments({ ...where, createdAt: { $gte: since } });
        trends[key] = added + " added in 30 days";
      }),
    );
  }
  const [currentTerm, personal, ...counts] = await Promise.all([
    allowed("administration")
      ? AcademicTerm.findOne({ start: { $lte: now }, end: { $gte: now } }).lean()
      : undefined,
    details,
    ...Object.values(counters),
    academic,
  ]);
  Object.keys(counters).forEach((key, i) => {
    metrics[key] = counts[i];
  });
  if (allowed("assignments")) {
    const ids = student ? (await coursesPending).courses.map((c) => c._id) : await courseIds(user);

    const records = student ? { student: user._id } : { course: { $in: ids } };
    metrics["Courses"] = ids.length;
    if (user.role === "faculty") {
      const slots = await Slot.find({ course: { $in: ids } })
        .select("course day start end room")
        .sort({ start: 1 })
        .populate("course", "code name")
        .lean();
      day = {
        date: now,
        classes: slots.filter((s) => working(now) && s.day === (new Date(now).getUTCDay() || 7)),
      };
      metrics["Weekly periods"] = slots.length;
      const scheduled = [...new Set(day.classes.map((s) => String(s.course._id)))];
      const recorded = await Attendance.distinct("course", {
        course: { $in: scheduled },
        date: now,
      });
      metrics["Courses without register today"] = scheduled.length - recorded.length;
    }
    if (allowed("performance")) {
      deadlines = await Assignment.find({
        ...(student ? { "exemptions.student": { $ne: user._id } } : {}),
        course: { $in: ids },
        due: { $gte: today() },
      })
        .sort({ due: 1, _id: 1 })
        .limit(5)
        .select("title due course")
        .populate("course", "code section semester")
        .lean();
      const work = !deadlines.length
        ? []
        : await Submission.aggregate([
            {
              $match: {
                ...(student ? { student: user._id } : {}),
                revision: { $ne: true },
                assignment: { $in: deadlines.map((t) => t._id) },
              },
            },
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
      const [schedule, report] = await academic;
      day = schedule;
      const totals = day.attendance.reduce(
        (sum, row) => ({ held: sum.held + row.held, present: sum.present + row.present }),
        { held: 0, present: 0 },
      );
      metrics.Attendance = totals.held
        ? Math.round((100 * totals.present) / totals.held) + "%"
        : "—";

      results = report.items
        .filter((r) => r.total !== null)
        .sort((a, b) => b.semester - a.semester)
        .slice(0, 4);
      metrics.CGPA =
        report.totals.find((row) => row.program === day.enrollment?.program?.code)?.gpa ?? "—";
      metrics["Due work"] = day.due;
    } else {
      const tasks = await Assignment.distinct("_id", { course: { $in: ids } });
      metrics["Awaiting review"] = await Submission.countDocuments({
        assignment: { $in: tasks },
        revision: { $ne: true },
        $or: [{ score: { $exists: false } }, { request: { $exists: true } }],
      });
    }
    const [trend, [passSummary]] = student
      ? personal.stats
      : await classStats(user, false, records);
    charts.push({
      title: "Attendance · last ten class dates",
      unit: "%",
      points: trend.reverse().map((r) => ({ name: r._id.slice(5), value: Math.round(r.value) })),
    });
    metrics["Pass rate"] = passSummary ? Math.round(passSummary.pass) + "%" : "—";
  }
  if (allowed("fees")) {
    const [[sum], months, latest] = student ? personal.finance : await financeStats(user, false);
    const format = (n) => "₹" + moneyFormat.format(n / 100);
    if (!student) {
      const net = (d) => latest.find((r) => r._id === d)?.collected || 0,
        a = net(now),
        b = net(yesterday);
      metrics["Net today"] = format(a);
      trends["Net today"] =
        b > 0
          ? (a >= b ? "+" : "") + (((a - b) * 100) / b).toFixed(1) + "% vs yesterday"
          : "Yesterday " + format(b);
    }
    metrics["Outstanding"] = format(sum ? sum.total - sum.paid - sum.aid : 0);
    metrics["Scholarships"] = format(sum?.aid || 0);
    metrics[student ? "Paid" : "Collected"] = format(sum?.paid || 0);
    charts.push({
      title: student ? "Payments by month" : "Fee collection by month",
      unit: "₹",
      points: months.reverse().map((r) => ({ name: r._id, value: r.collected / 100 })),
    });
  }
  metrics.Notices = student
    ? personal.notices
    : await Notice.countDocuments(await noticesFor(user));
  const cohorts = allowed("administration")
    ? await Enrollment.aggregate([
        {
          $group: {
            _id: {
              department: "$department",
              program: "$program",
              term: "$term",
              semester: "$semester",
              batch: "$batch",
            },
            count: { $sum: 1 },
          },
        },
        ...[
          ["department", Department],
          ["program", Program],
          ["term", AcademicTerm],
        ].map(([name, model]) => ({
          $lookup: {
            from: model.collection.name,
            localField: "_id." + name,
            foreignField: "_id",
            as: name,
          },
        })),
        {
          $project: {
            _id: 0,
            count: 1,
            batch: "$_id.batch",
            semester: "$_id.semester",
            department: { $arrayElemAt: ["$department.code", 0] },
            program: { $arrayElemAt: ["$program.code", 0] },
            session: { $ifNull: [{ $arrayElemAt: ["$term.name", 0] }, "Unassigned"] },
          },
        },
      ])
    : undefined;
  return { metrics, trends, charts, deadlines, currentTerm, day, cohorts, results };
}
async function classStats(user, student, records) {
  const trendStages = [
    { $match: { status: { $in: ["Present", "Absent"] } } },
    {
      $group: {
        _id: "$date",
        value: { $avg: { $cond: [{ $eq: ["$status", "Present"] }, 100, 0] } },
      },
    },
    { $sort: { _id: -1 } },
    { $limit: 10 },
  ];
  const trendQuery = student
    ? trendsFor(user._id, trendStages)
    : Attendance.aggregate([{ $match: records }, ...trendStages]);
  const markStages = [
    {
      $match: {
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
              {
                $gte: [
                  { $add: ["$internal", "$external"] },
                  { $ifNull: ["$scale.pass", policy.bands.at(-2)[0]] },
                ],
              },
              100,
              0,
            ],
          },
        },
      },
    },
  ];
  const marksQuery = student
    ? gradesFor(user._id, markStages)
    : Mark.aggregate([{ $match: records }, ...markStages]);
  return Promise.all([trendQuery, marksQuery]);
}
async function financeStats(user, student) {
  const match = feeScope(user);
  const feeStages = [
    {
      $group: {
        _id: null,
        total: { $sum: "$amount" },
        paid: { $sum: "$paid" },
        aid: { $sum: "$aid" },
      },
    },
  ];
  return student
    ? await feesFor(user._id, [
        { $facet: { totals: feeStages, months: collections({}, 6).pipeline() } },
      ]).then(([row]) => [row.totals, row.months, []])
    : await Promise.all([
        Invoice.aggregate(feeStages),
        collections(match, 6),
        collections(match, 2, true),
      ]);
}
