import { Router } from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { forms, id } from "../config/academicValidation.js";
import { validate, ok, fail } from "../utils/http.js";
import { checkPermission } from "../middleware/auth.js";
import { AcademicTerm } from "../models/Academic.js";
import { Session } from "../models/Session.js";
import { mutate, target } from "../services/registrar.js";
import { today, assignmentFor } from "../services/operations.js";
import { performance, fillAttendance } from "../services/performance.js";
import { addTerm, advance, importStudents } from "../services/administration.js";
export const academics = Router();
const admin = checkPermission("administration", "update");
const date = z.iso.date();
const code = forms.enrollments.shape.section;
const group = {
  code,
  semester: forms.enrollments.shape.semester,
  section: code,
  batch: forms.enrollments.shape.batch,
  term: id,
  confirm: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
};
const student = z.strictObject({
  name: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[^<>\p{Cc}]+$/u),
  email: z.email().max(254).toLowerCase(),
  rollNumber: code,
});
const respond = (handler) => async (req, res) => ok(res, await handler(req));
function key(req) {
  if (!id.safeParse(req.params.id).success) fail(400, "Invalid ID.");
  return req.params.id;
}
const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(80).default(""),
  order: z.enum(["asc", "desc"]).default("asc"),
};
function read(fields, fn) {
  return respond((req) => {
    const result = z.strictObject({ ...paging, ...fields }).safeParse(req.query);
    if (!result.success) fail(400, "Invalid search parameters.");
    return fn(req.user, result.data);
  });
}
academics.get(
  "/performance",
  checkPermission("performance", "read"),
  read(
    {
      course: id,
      sort: z
        .enum(["name", "rollNumber", "total", "percent", "coursework", "prediction", "overdue"])
        .default("rollNumber"),
      filter: z
        .enum([
          "Low attendance",
          "Missing work",
          "Failing",
          "Pending marks",
          "Overdue work",
          "Declining scores",
        ])
        .optional(),
      report: z.literal("all").optional(),
    },
    performance,
  ),
);
academics.get(
  "/insights",
  checkPermission("insights", "read"),
  read({ course: id }, (user, query) =>
    performance(user, { ...query, sort: "rollNumber", page: 1, size: 1 }),
  ),
);
academics.post(
  "/attendance/fill",
  checkPermission("attendance", "update"),
  validate(
    z.strictObject({
      course: id,
      date: date.refine((d) => d <= today(), "Choose today or an earlier date."),
      period: z.number().int().min(1).max(16),
      status: z.enum(["Present", "Absent", "Excused"]),
    }),
  ),
  respond((req) => fillAttendance(req.user, req.body)),
);
academics.patch(
  "/assignments/:id/deadline",
  checkPermission("assignments", "update"),
  validate(z.strictObject({ due: date, previous: date })),
  respond((req) =>
    mutate(async () => {
      const task = await assignmentFor(req.user, key(req));
      if (task.due !== req.body.previous) fail(409, "Deadline changed. Refresh and try again.");
      if (req.body.due < today() || req.body.due <= task.due)
        fail(400, "Choose a later deadline on or after today.");
      task.due = req.body.due;
      await task.save();
      return { id: task.id };
    }),
  ),
);
academics.post(
  "/users/:id/revoke",
  admin,
  validate(z.strictObject({})),
  respond((req) =>
    mutate(async () => {
      const user = await target("users", key(req), req.user);
      user.credentialVersion++;
      user.resetHash = undefined;
      user.resetExpires = undefined;
      user.resetRequestedAt = undefined;
      await user.save();
      await Session.deleteMany({ user: user._id });
      return { id: user.id };
    }),
  ),
);
academics.get(
  "/terms",
  checkPermission("administration", "read"),
  read(
    {
      sort: z.enum(["name", "start", "end"]).default("start"),
      filter: z.enum(["Current", "Upcoming", "Ended"]).optional(),
    },
    async (actor, { sort, order, q, page, size, filter }) => {
      const now = today();
      const where = {
        ...{
          Current: { start: { $lte: now }, end: { $gte: now } },
          Upcoming: { start: { $gt: now } },
          Ended: { end: { $lt: now } },
        }[filter],
      };
      if (q) where.name = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const items = await AcademicTerm.find(where)
        .sort({ [sort]: order === "desc" ? -1 : 1, _id: 1 })
        .skip((page - 1) * size)
        .limit(size)
        .lean();
      return { items, total: await AcademicTerm.countDocuments(where) };
    },
  ),
);
academics.post(
  "/terms",
  admin,
  validate(z.strictObject({ name: z.string().trim().min(2).max(100), start: date, end: date })),
  respond((req) => addTerm(req.body)),
);
academics.post(
  "/administration/import",
  admin,
  rateLimit({
    limit: 30,
    windowMs: 900000,
    message: { success: false, error: { message: "Please wait before importing more students." } },
  }),
  validate(z.strictObject({ ...group, rows: z.array(student).min(1).max(25) })),
  respond((req) => importStudents(req.body)),
);
academics.post(
  "/administration/promote",
  admin,
  validate(z.strictObject(group)),
  respond((req) => advance(req.user, req.body)),
);
