import { appointments } from "./appointments.js";
import { history, revise } from "../services/releases.js";
import { Router } from "express";
import { z } from "zod";
import { today } from "../services/operations.js";
import { FollowUp, PlannerTemplate, Feedback, Grievance } from "../models/Support.js";
import { checkPermission } from "../middleware/auth.js";
import { id } from "../config/academicValidation.js";
import { fail, ok, validate } from "../utils/http.js";
import { mutate, target } from "../services/registrar.js";
import { pageOf } from "../services/teaching.js";
import { plan, validatePlan } from "../services/planner.js";
import { attendanceReport, evaluations } from "../services/support.js";
const permit = (a) => checkPermission("support", a);
const body = (fields) => validate(z.strictObject(fields));
const rating = z.number().int().min(1).max(5);
export const support = Router();
support.use(permit("read"));
support.use(appointments);
support.get("/releases", async (req, res) => {
  const p = z
    .strictObject({
      q: z.string().trim().max(80).default(""),
      filter: z
        .enum([
          "Draft",
          "Active",
          "Pending",
          "Rejected",
          "Reversed",
          "Recorded",
          "Scheduled",
          "Blocked",
          "Cancelled",
        ])
        .optional(),
      page: z.coerce.number().int().min(1).max(100000).default(1),
      size: z.coerce.number().int().min(1).max(50).default(10),
      sort: z.literal("createdAt").optional(),
      order: z.enum(["asc", "desc"]).default("desc"),
    })
    .safeParse(req.query);
  if (!p.success) fail(400, "Invalid release filters.");
  ok(res, await history(req.user, p.data));
});
support.post(
  "/releases",
  body({
    release: id,
    action: z.enum(["request", "approve", "reject", "cancel", "submit"]),
    reason: z.string().trim().min(8).max(300),
  }),
  async (req, res) => {
    ok(res, await revise(req.user, req.body));
  },
);
support.post(
  "/follow-up",
  permit("report"),
  body({
    course: id,
    student: id,
    revision: z.number().int().nonnegative(),
    stage: z.enum(["Contacted", "Monitoring", "Closed"]),
    action: z.enum(["Reminder", "Meeting", "Recovery plan", "Review"]),
    due: z.iso.date().optional(),
  }),
  async (req, res) => {
    const data = req.body;
    if (data.stage !== "Closed" && (!data.due || data.due < today()))
      fail(400, "Choose a follow-up date today or later.");
    ok(
      res,
      await mutate(async () => {
        const report = await attendanceReport(req.user);
        const row = report.items.find((r) => r._id === data.course + "-" + data.student);
        if (!row) fail(404, "Student unavailable or attendance has recovered.");
        if (data.revision !== row.revision) fail(409, "Follow-up changed. Refresh before saving.");
        if (data.stage === "Closed" && (!row.revision || row.stage === "Closed"))
          fail(409, "Start a follow-up before closing it.");
        const saved = await FollowUp.create({
          ...data,
          due: data.stage === "Closed" ? undefined : data.due,
          baseline: row.stage === "Closed" ? row.percent : row.baseline,
          percent: row.percent,
          editor: req.user._id,
          revision: row.revision + 1,
        });
        return { id: saved.id };
      }),
    );
  },
);
support.get("/summary", permit("summary"), async (req, res) => {
  const { stats } = await attendanceReport(req.user);
  const rows = await evaluations(req.user);
  const available = rows.filter((r) => r.stage === "Available");
  const result = { ...stats, evaluated: available.length, waiting: rows.length - available.length };
  if (["admin", "super_admin"].includes(req.user.role)) {
    const cases = await Grievance.aggregate([{ $group: { _id: "$stage", count: { $sum: 1 } } }]);
    result.cases = Object.fromEntries(cases.map((c) => [c._id, c.count]));
  }
  ok(res, result);
});
const filters = z.strictObject({
  view: z.enum(["attendance", "feedback", "cases"]),
  q: z.string().trim().max(80).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(10),
  sort: z
    .enum([
      "name",
      "subject",
      "code",
      "percent",
      "needed",
      "createdAt",
      "stage",
      "clarity",
      "support",
    ])
    .default("name"),
  order: z.enum(["asc", "desc"]).default("asc"),
  filter: z
    .enum([
      "",
      "Open",
      "Reviewing",
      "Resolved",
      "Submitted",
      "Pending",
      "Waiting",
      "Available",
      "Unassigned",
      "Contacted",
      "Monitoring",
      "Closed",
      "Overdue",
      "Below 50%",
      "50% and above",
    ])
    .optional(),
  report: z.literal("all").optional(),
});
support.get(
  "/",
  (req, res, next) => {
    const p = filters.safeParse(req.query);
    if (!p.success) fail(400, "Invalid search options.");
    req.filters = p.data;
    if (p.data.report && p.data.view !== "attendance")
      fail(400, "Only attendance can be exported.");
    return permit(
      p.data.view === "attendance"
        ? "report"
        : req.user.role === "student"
          ? "submit"
          : p.data.view === "cases"
            ? "resolve"
            : "report",
    )(req, res, next);
  },
  async (req, res) => {
    const p = req.filters,
      u = req.user;
    let items,
      stats = {};
    if (p.view === "feedback") items = await evaluations(u);
    else if (p.view === "attendance") ({ items, stats } = await attendanceReport(u));
    else {
      const where = u.role === "student" ? { student: u._id } : {};
      items = (await Grievance.find(where).populate("student", "name").lean()).map((r) => ({
        ...r,
        name: r.student?.name || "Former student",
        createdAt: r.createdAt.toISOString(),
      }));
    }
    for (const row of items) if (row.stage) stats[row.stage] = (stats[row.stage] || 0) + 1;
    items = items.filter(
      (r) =>
        (!p.filter ||
          p.filter === r.stage ||
          (p.filter === "Overdue" && r.due < today() && r.stage !== "Closed") ||
          (p.filter === "Below 50%" && r.percent < 50) ||
          (p.filter === "50% and above" && r.percent >= 50)) &&
        [r.name, r.subject, r.code, r.section, r.roll, r.category]
          .join(" ")
          .toLowerCase()
          .includes(p.q.toLowerCase()),
    );
    if (p.report && items.length > 5000) fail(400, "Narrow your search to 5,000 rows or fewer.");
    ok(res, { ...pageOf(items, p.report ? { ...p, page: 1, size: 5000 } : p), stats });
  },
);
const weekday = z.number().int().min(1).max(7);
const roomName = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .transform((v) => v.toUpperCase().replace(/\s+/g, " "));
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const settings = {
  rooms: z
    .array(
      z.union([
        roomName,
        z.strictObject({
          name: roomName,
          capacity: z.number().int().min(1).max(5000),
          closed: z.array(weekday).max(7).default([]),
        }),
      ]),
    )
    .min(1)
    .max(12),
  days: z.array(weekday).min(1).max(7).optional(),
  windows: z
    .array(z.strictObject({ start: time, end: time }))
    .min(1)
    .max(12)
    .optional(),
  dailyLimit: z.number().int().min(1).max(12).optional(),
  periods: z.number().int().min(1).max(5),
};
const templateScope = (user) => ({ owner: user._id, department: user.department ?? null });
support.get("/plan/template", permit("plan"), async (req, res) => {
  const record = await PlannerTemplate.findOne(templateScope(req.user))
    .select("settings __v")
    .lean();
  ok(res, record ? { settings: record.settings, version: record.__v } : null);
});
support.post(
  "/plan/template",
  permit("plan"),
  body({ ...settings, version: z.number().int().nonnegative().nullable() }),
  async (req, res) => {
    const { version, ...options } = req.body;
    if (
      !options.windows ||
      !options.days ||
      !options.dailyLimit ||
      options.rooms.some((r) => typeof r === "string")
    )
      fail(400, "Include all room capacities, periods and teaching days.");
    validatePlan(options);
    ok(
      res,
      await mutate(async () => {
        const filter = templateScope(req.user);
        const previous = await PlannerTemplate.findOne(filter);
        if ((previous?.__v ?? null) !== version)
          fail(409, "Template changed. Load the latest template first.");
        const row = previous || new PlannerTemplate(filter);
        row.set({ settings: options });
        if (previous) row.increment();
        await row.save();
        return { id: row.id, version: row.__v };
      }),
    );
  },
);
support.post(
  "/plan",
  permit("plan"),
  body({
    ...settings,
    draft: z.boolean().optional(),
    effective: z.iso.date().optional(),
    confirm: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  async (req, res) => ok(res, await plan(req.user, req.body)),
);
support.post(
  "/feedback",
  permit("submit"),
  body({ course: id, faculty: id, clarity: rating, support: rating }),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        const c = await target("courses", req.body.course, req.user);
        if (String(c.faculty) !== req.body.faculty)
          fail(409, "Teacher changed. Refresh this page.");
        const keys = { student: req.user._id, course: c._id, faculty: c.faculty };
        if (await Feedback.exists(keys)) fail(409, "Feedback already submitted.");
        const saved = await Feedback.create({
          ...keys,
          clarity: req.body.clarity,
          support: req.body.support,
        });
        return { id: saved.id };
      }),
      201,
    );
  },
);
support.post(
  "/cases",
  permit("submit"),
  body({
    category: z.enum(["Academic", "Facilities", "Fees", "Other"]),
    subject: z.string().trim().min(4).max(100),
    detail: z.string().trim().min(10).max(1200),
  }),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        if (
          (await Grievance.countDocuments({ student: req.user._id, stage: { $ne: "Resolved" } })) >=
          10
        )
          fail(409, "You already have ten active requests.");
        return Grievance.create({ ...req.body, student: req.user._id });
      }),
      201,
    );
  },
);
support.patch(
  "/cases/:id/review",
  permit("resolve"),
  body({
    stage: z.enum(["Reviewing", "Resolved"]),
    reply: z.string().trim().min(5).max(600),
    version: z.number().int().min(0),
  }),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid reference.");
    ok(
      res,
      await mutate(async () => {
        const { stage, reply, version } = req.body;
        const row = await Grievance.findOneAndUpdate(
          { _id: req.params.id, __v: version, stage: stage === "Reviewing" ? "Open" : "Reviewing" },
          { $set: { stage, reply, reviewer: req.user._id }, $inc: { __v: 1 } },
          { returnDocument: "after" },
        );
        if (!row) fail(409, "Request changed. Refresh before replying.");
        return row;
      }),
    );
  },
);
