import { issuePass, usePass, passCode } from "../services/passes.js";
import { Router } from "express";
import { z } from "zod";
import { id } from "../config/academicValidation.js";
import { enabled } from "../config/tenant.js";
import { can } from "../config/permissions.js";
import { checkPermission } from "../middleware/auth.js";
import { ok, fail, validate } from "../utils/http.js";
import { mutate, scope } from "../services/registrar.js";
import { today } from "../services/operations.js";
import { User } from "../models/User.js";
import { Grievance } from "../models/Support.js";
import { Duty, activeDuty } from "../models/Duty.js";
import { Allocation } from "../models/Campus.js";
import { Course, Enrollment } from "../models/Academic.js";
import { Invoice } from "../models/Operations.js";
import { ServiceCase, types, states } from "../models/ServiceCase.js";
export const services = Router();
const appeal = "Grievance appeal";
const academic = ["Attendance", "Exam query", "Mentoring", "Placement advice"];
const library = ["Past paper", "Syllabus"];
const leave = "Hostel leave",
  receipt = "Receipt review";
const available = (k) =>
  !([leave, ...library].includes(k) && !enabled("campus")) &&
  !(k === "Placement advice" && !enabled("careers")) &&
  !([appeal, "Mentoring"].includes(k) && !enabled("support"));
async function access(user) {
  const student = user.role === "student",
    staff = user.role === "faculty";
  const grants = staff
    ? await Duty.distinct("duty", activeDuty(user, { $in: ["warden", "gate", "librarian"] }))
    : [];
  const warden = grants.includes("warden"),
    gate = grants.includes("gate");
  const kinds = types.filter(available);
  const clauses = [];
  if (user.role === "admin" && (await Duty.exists(activeDuty(user, "appeals"))))
    clauses.push({ kind: appeal, excluded: { $ne: user._id } });
  if (student) clauses.push({ student: user._id });
  if (staff)
    clauses.push({
      teacher: user._id,
      course: { $in: await Course.distinct("_id", { faculty: user._id }) },
      kind: { $in: academic },
    });
  if (can(user.role, "services", "finance")) clauses.push({ kind: receipt });
  if (grants.includes("librarian")) clauses.push({ kind: { $in: library } });
  if (warden) clauses.push({ kind: leave });
  else if (gate) clauses.push({ kind: leave, status: { $in: ["Approved", "Outside"] } });
  return { student, warden, gate, kinds, where: { $or: clauses, kind: { $in: kinds } } };
}
function actions(row, a) {
  if (row.kind === leave) {
    if (a.student) return ["Open", "Approved"].includes(row.status) ? ["Cancel"] : [];
    if (a.warden && row.status === "Open") return ["Approve", "Deny"];
    if (
      a.gate &&
      row.status === "Approved" &&
      row.start <= today() &&
      row.end >= today() &&
      !row.events.some((e) => e.action === "Approve" && String(e.by) === String(a.actor))
    )
      return ["Exit"];
    if (a.gate && row.status === "Outside") return ["Return"];
    return [];
  }
  if (!["Open", "Answered"].includes(row.status)) return [];
  return a.student
    ? [...(row.status === "Answered" ? ["Reply"] : []), "Close"]
    : row.status === "Open"
      ? ["Answer"]
      : [];
}
const note = z.string().trim().min(3).max(800);
const create = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal(appeal), grievance: id, note }),
  z.strictObject({ kind: z.enum(academic), course: id, note }),
  z.strictObject({ kind: z.enum(library), reference: z.string().trim().min(3).max(120), note }),
  z.strictObject({ kind: z.literal(receipt), reference: z.string().trim().min(1).max(64), note }),
  z.strictObject({ kind: z.literal(leave), start: z.iso.date(), end: z.iso.date(), note }),
]);
services.post(
  "/services",
  checkPermission("services", "request"),
  validate(create),
  async (req, res) => {
    const { kind, note, course, start, end, reference } = req.body;
    const student = req.user._id;
    ok(
      res,
      await mutate(async () => {
        if (!available(kind)) fail(403, "Module unavailable.");
        const enrollment = await Enrollment.findOne({ student });
        if (!enrollment?.erpNumber) fail(409, "An active ERP identity is required.");
        const data = {
          student,
          erp: enrollment.erpNumber,
          kind,
          reference,
          events: [{ by: student, action: "Submit", note }],
        };
        if (kind === appeal) {
          const original = await Grievance.findOne({
            _id: req.body.grievance,
            student,
            stage: "Resolved",
          });
          if (!original) fail(404, "Resolved case unavailable.");
          const now = new Date();
          const holders = await Duty.distinct("holder", {
            duty: "appeals",
            start: { $lte: now },
            expiry: { $gt: now },
            revokedAt: null,
            holder: { $ne: original.reviewer },
          });
          if (!(await User.exists({ _id: { $in: holders }, active: true, role: "admin" })))
            fail(409, "No independent appeals officer is currently assigned.");
          Object.assign(data, {
            grievance: original._id,
            excluded: original.reviewer,
            reference: "Case " + original.id,
          });
        }
        if (course) {
          const c = await Course.findOne({ ...(await scope(req.user, "courses")), _id: course });
          if (!c) fail(404, "Course unavailable.");
          Object.assign(data, { teacher: c.faculty, course, reference: c.code });
        }
        if (kind === receipt) {
          const inv = await Invoice.findOne({ student, "payments.reference": reference });
          if (!inv) fail(404, "Payment unavailable.");
          data.invoice = inv._id;
        }
        if (kind === leave) {
          if (start < today() || end < start || Date.parse(end) - Date.parse(start) > 30 * 86400000)
            fail(400, "Choose a current or future leave of up to 31 days.");
          const bed = await Allocation.findOne({
            student,
            kind: "Hostel",
            status: "Active",
            due: { $gte: end },
          });
          if (!bed) fail(409, "A hostel allocation must cover this leave.");
          if (
            await ServiceCase.exists({
              student,
              kind,
              status: { $in: ["Open", "Approved", "Outside"] },
              start: { $lte: end },
              end: { $gte: start },
            })
          )
            fail(409, "Overlapping leave.");
          Object.assign(data, {
            start,
            end,
            allocation: bed._id,
            reference: bed.snapshot.code + " · Bed " + bed.unit,
          });
        }
        if (
          await ServiceCase.exists({
            student,
            kind,
            reference: data.reference,
            status: { $in: ["Open", "Answered"] },
            ...(start ? { start } : {}),
          })
        )
          fail(409, "Close your previous request first.");
        const row = await ServiceCase.create(data);
        return { id: row.id };
      }),
      201,
    );
  },
);
services.get("/services", checkPermission("services", "read"), async (req, res) => {
  const parsed = z
    .strictObject({
      page: z.coerce.number().int().min(1).max(10000).default(1),
      size: z.coerce.number().int().min(1).max(30).default(10),
      sort: z.enum(["updatedAt", "createdAt", "kind"]).default("updatedAt"),
      order: z.enum(["asc", "desc"]).default("desc"),
      filter: z.enum([...types, ...states]).optional(),
      q: z.string().trim().max(80).default(""),
    })
    .safeParse(req.query);
  if (!parsed.success) fail(400, "Invalid request filters.");
  const { page, size, sort, order, filter, q } = parsed.data;
  const a = await access(req.user);
  a.actor = req.user._id;
  const where = { $and: [a.where] };
  if (filter) where.$and.push(types.includes(filter) ? { kind: filter } : { status: filter });
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    where.$and.push({ $or: [{ erp: pattern }, { reference: pattern }] });
  }
  const rows = await ServiceCase.find(where)
    .sort({ [sort]: order === "asc" ? 1 : -1, _id: 1 })
    .skip((page - 1) * size)
    .limit(size)
    .populate("student", "name")
    .lean();
  const invoices = await Invoice.find({
    _id: { $in: rows.filter((r) => r.invoice).map((r) => r.invoice) },
  })
    .select("student payments reversals")
    .lean();
  const items = rows.map((r) => {
    const inv = invoices.find((i) => i._id.equals(r.invoice) && i.student.equals(r.student?._id));
    const payment = inv?.payments.find((p) => p.reference === r.reference);
    const receiptInfo = payment
      ? {
          amount: payment.amount,
          date: payment.date,
          method: payment.method,
          reversed: inv.reversals
            .filter((v) => v.status === "Approved" && v.payment.equals(payment._id))
            .reduce((n, v) => n + v.amount, 0),
        }
      : undefined;
    const gateOnly = r.kind === leave && !a.warden && !a.student;
    return {
      receiptInfo,
      _id: r._id,
      __v: r.__v,
      erp: r.erp,
      name: r.student?.name,
      kind: r.kind,
      status: r.status,
      start: r.start,
      end: r.end,
      reference: r.reference,
      updatedAt: r.updatedAt,
      actions: actions(r, a),
      events: r.events.map(({ action, note, at }) => ({
        action,
        at,
        ...(!gateOnly ? { note } : {}),
      })),
    };
  });
  const breakdown = await ServiceCase.aggregate([
    { $match: where },
    {
      $group: {
        _id: { status: "$status", kind: "$kind" },
        count: { $sum: 1 },
        oldest: { $min: "$updatedAt" },
      },
    },
    { $sort: { "_id.kind": 1, "_id.status": 1 } },
  ]);
  const counts = states
    .map((status) => ({
      _id: status,
      count: breakdown.filter((b) => b._id.status === status).reduce((n, b) => n + b.count, 0),
    }))
    .filter((c) => c.count);
  const courses = a.student
    ? await Course.find(await scope(req.user, "courses"))
        .select("code name")
        .sort({ code: 1 })
        .lean()
    : [];
  ok(res, {
    items,
    total: counts.reduce((n, c) => n + c.count, 0),
    counts,
    page,
    size,
    breakdown,
    resolved:
      a.student && a.kinds.includes(appeal)
        ? await Grievance.find({ student: req.user._id, stage: "Resolved" })
            .sort({ updatedAt: -1 })
            .limit(50)
            .select("subject")
            .lean()
        : [],
    kinds: a.kinds,
    courses,
  });
});
services.post(
  "/services/:id/pass",
  checkPermission("services", "request"),
  validate(z.strictObject({})),
  async (req, res) => {
    if (!enabled("campus") || !id.safeParse(req.params.id).success) fail(404, "Pass unavailable.");
    ok(
      res,
      await mutate(async () => {
        const row = await ServiceCase.findOne({
          _id: req.params.id,
          student: req.user._id,
          kind: leave,
          status: { $in: ["Approved", "Outside"] },
        });
        if (!row || (row.status === "Approved" && (row.start > today() || row.end < today())))
          fail(409, "Pass unavailable today.");
        return issuePass(req.user, row, row.status === "Outside" ? "Return" : "Exit");
      }),
    );
  },
);
services.post(
  "/services/:id/respond",
  checkPermission("services", "read"),
  validate(
    z.strictObject({
      version: z.number().int().nonnegative(),
      code: passCode.optional(),
      action: z.enum(["Cancel", "Approve", "Deny", "Exit", "Return", "Answer", "Reply", "Close"]),
      note,
    }),
  ),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid request.");
    ok(
      res,
      await mutate(async () => {
        const a = await access(req.user);
        a.actor = req.user._id;
        const row = await ServiceCase.findOne({ ...a.where, _id: req.params.id });
        if (!row) fail(404, "Request unavailable.");
        const { version, action, note } = req.body;
        if (row.__v !== version) fail(409, "Request changed. Refresh first.");
        if (!actions(row, a).includes(action)) fail(403, "Action unavailable.");
        if (action === "Approve" || action === "Exit") {
          if (
            row.end < today() ||
            !(await Allocation.exists({
              _id: row.allocation,
              student: row.student,
              status: "Active",
              due: { $gte: row.end },
            }))
          )
            fail(409, "Leave or allocation expired.");
          if (
            action === "Exit" &&
            (await ServiceCase.exists({ student: row.student, kind: leave, status: "Outside" }))
          )
            fail(409, "Already outside.");
        }
        if (action === "Exit" || (action === "Return" && req.body.code))
          await usePass(row, action, req.body.code);
        if (action === "Reply" && row.events.length >= 39)
          fail(409, "Close and start a new thread.");
        row.status = {
          Approve: "Approved",
          Deny: "Denied",
          Exit: "Outside",
          Return: "Returned",
          Cancel: "Cancelled",
          Reply: "Open",
          Answer: "Answered",
          Close: "Closed",
        }[action];
        row.events.push({ action, by: req.user._id, note });
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
