import { measurements, backupState } from "./diagnostics.js";
import { together } from "../utils/coalesce.js";
import { z } from "zod";
import mongoose from "mongoose";
import { AcademicTerm, Course, Department, Program, Enrollment } from "../models/Academic.js";
import { Attendance, scheduledExams, Mark } from "../models/Teaching.js";
import { Admission } from "../models/Registry.js";
import { StaffLeave, Event } from "../models/Institution.js";
import { Invoice } from "../models/Operations.js";
import { User } from "../models/User.js";
import { can } from "../config/permissions.js";
import { rowScope } from "../middleware/auth.js";
import { reviewScope } from "./institution.js";
import { register } from "./lectures.js";
import { today } from "./operations.js";
import { fail } from "../utils/http.js";
import { alertsEnabled } from "./mail.js";
import { policy } from "../config/grading.js";

const shift = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
const filters = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  session: z.string().max(100).optional(),
  semester: z.coerce.number().int().min(1).max(16).optional(),
  batch: z.coerce.number().int().min(1900).max(2200).optional(),
  department: z.string().max(20).optional(),
  program: z.string().max(20).optional(),
});

export async function comparison(actor, query) {
  const parsed = filters.safeParse(query);
  if (!parsed.success) fail(400, "Invalid academic filters.");
  const { session, semester, batch, department, program } = parsed.data;
  const term = session ? await AcademicTerm.findOne({ name: session }).lean() : null;
  if (session && !term) fail(400, "Unknown academic session.");
  const from = parsed.data.from || term?.start || shift(today(), -29),
    to = parsed.data.to || term?.end || today();
  if (from > to || (term && (from < term.start || to > term.end)))
    fail(400, "Choose an ordered date range within the session.");
  const range = 1 + (Date.parse(to) - Date.parse(from)) / 86400000;
  if (range > 730) fail(400, "Choose up to two years.");
  const previous = shift(from, -range);
  const deps = await Department.find({
    ...departmentScope(actor),
    ...(department ? { code: department } : {}),
  })
    .select("code")
    .lean();
  const where = {
    department: { $in: deps.map((d) => d._id) },
    ...(semester ? { semester } : {}),
    ...(batch ? { batch } : {}),
  };
  if (program) where.program = { $in: await Program.distinct("_id", { code: program }) };
  const courses = await Course.find(where).select("department").lean();
  const rows = await Attendance.aggregate([
    {
      $match: {
        course: { $in: courses.map((c) => c._id) },
        date: { $gte: previous, $lte: to },
        status: { $in: ["Present", "Absent"] },
      },
    },
    {
      $group: {
        _id: { course: "$course", current: { $gte: ["$date", from] } },
        held: { $sum: 1 },
        present: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] } },
      },
    },
  ]);
  const byCourse = new Map(courses.map((c) => [String(c._id), String(c.department)]));
  const values = new Map(
    deps.map((d) => [
      String(d._id),
      { code: d.code, held: 0, present: 0, priorHeld: 0, priorPresent: 0 },
    ]),
  );
  for (const row of rows) {
    const d = values.get(byCourse.get(String(row._id.course)));
    d[row._id.current ? "held" : "priorHeld"] += row.held;
    d[row._id.current ? "present" : "priorPresent"] += row.present;
  }
  return {
    from,
    to,
    previous,
    items: [...values.values()].sort((a, b) => a.code.localeCompare(b.code)),
  };
}
function departmentScope(actor) {
  return actor.role === "hod" ? { _id: rowScope(actor, "departments").department } : {};
}

const upcomingEvents = together(() =>
  Event.find({ status: "Scheduled", date: { $gte: today() } })
    .sort({ date: 1, start: 1 })
    .limit(5)
    .select("name date start venue")
    .lean(),
);
export async function daily(actor, config, studentSchedule) {
  const role = actor.role,
    allowed = (resource, action = "read") => can(role, resource, action);
  const admin = allowed("administration"),
    teaching = ["faculty", "hod"].includes(role);
  const date = today(),
    out = {},
    jobs = [];
  function add(name, promise) {
    jobs.push(
      Promise.resolve(promise).then((value) => {
        out[name] = value;
      }),
    );
  }
  if (admin || teaching || role === "student") {
    const scope =
      role === "student"
        ? { "candidates.student": actor._id }
        : role === "faculty"
          ? { invigilator: actor._id }
          : role === "hod"
            ? { course: { $in: await Course.distinct("_id", rowScope(actor, "courses")) } }
            : {};
    add(
      "exams",
      studentSchedule
        ? studentSchedule.then((s) => s.items)
        : scheduledExams({ ...scope, date: { $gte: date } }, 5),
    );
  }
  if (allowed("institution", "events")) add("events", upcomingEvents());
  if (admin || role === "hod")
    add("sessions", AcademicTerm.find().sort({ start: -1 }).select("name start end").lean());
  if (admin)
    add("admissions", Admission.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]));
  if (allowed("institution", "review"))
    add(
      "leavePending",
      User.distinct("_id", reviewScope(actor)).then((ids) =>
        StaffLeave.countDocuments({ employee: { $in: ids }, status: "Pending" }),
      ),
    );
  if (allowed("fees", "review")) {
    add(
      "payments",
      Invoice.aggregate([
        { $unwind: "$requests" },
        { $match: { "requests.status": "Pending" } },
        { $group: { _id: "$requests.kind", count: { $sum: 1 } } },
      ]),
    );
    add(
      "reversals",
      Invoice.aggregate([
        { $unwind: "$reversals" },
        { $match: { "reversals.status": "Pending" } },
        { $count: "count" },
      ]).then(([r]) => r?.count || 0),
    );
  }
  if (teaching) {
    add(
      "leave",
      StaffLeave.find({ employee: actor._id, end: { $gte: date } })
        .sort({ start: 1 })
        .limit(3)
        .select("start end status")
        .lean(),
    );
    add(
      "week",
      register(actor, {
        date,
        q: "",
        page: 1,
        size: 1,
        sort: "when",
        order: "asc",
        report: true,
      }).then(({ completed, uncovered, due, total, report }) => ({
        completed,
        uncovered,
        due,
        total,
        cover: report.filter((r) => r.substitute).length,
        remaining: report.filter((r) => r.canComplete).length,
      })),
    );
    const ids = await Course.distinct("_id", rowScope(actor, "courses"));
    add(
      "subjects",
      Course.find({ _id: { $in: ids } })
        .select("code name section")
        .sort({ code: 1 })
        .limit(12)
        .lean(),
    );
    add(
      "shortage",
      Attendance.aggregate([
        { $match: { course: { $in: ids }, status: { $in: ["Present", "Absent"] } } },
        {
          $group: {
            _id: { student: "$student", course: "$course" },
            rate: { $avg: { $cond: [{ $eq: ["$status", "Present"] }, 100, 0] } },
          },
        },
        { $match: { rate: { $lt: policy.attendanceMinimum } } },
        { $group: { _id: "$_id.student" } },
        { $count: "count" },
      ]).then(([r]) => r?.count || 0),
    );
    add(
      "partialMarks",
      Course.aggregate([
        { $match: { _id: { $in: ids } } },
        {
          $lookup: {
            from: Enrollment.collection.name,
            localField: "program",
            foreignField: "program",
            let: { batch: "$batch", semester: "$semester", section: "$section" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: ["batch", "semester", "section"].map((field) => ({
                      $eq: ["$" + field, "$$" + field],
                    })),
                  },
                },
              },
              { $project: { student: 1 } },
            ],
            as: "roster",
          },
        },
        { $unwind: "$roster" },
        {
          $lookup: {
            from: Mark.collection.name,
            localField: "_id",
            foreignField: "course",
            let: { student: "$roster.student" },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ["$student", "$$student"] },
                  internal: { $ne: null },
                  external: { $ne: null },
                },
              },
              { $project: { _id: 1 } },
            ],
            as: "complete",
          },
        },
        { $match: { "complete.0": { $exists: false } } },
        { $count: "count" },
      ]).then(([r]) => r?.count || 0),
    );
  }
  if (allowed("settings")) {
    const stamp = config.BACKUP_VERIFIED_AT;
    out.health = {
      database: mongoose.connection.readyState === 1,
      mail: alertsEnabled(config),
      backup: stamp || null,
      backupState: backupState(stamp),
      requests: { ...measurements() },
    };
    add(
      "recovery",
      User.countDocuments({ resetRequestedAt: { $gte: new Date(Date.now() - 86400000) } }),
    );
  }
  await Promise.all(jobs);
  return out;
}
