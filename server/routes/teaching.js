import { Router } from "express";
import { z } from "zod";
import { id } from "../config/academicValidation.js";
import { policy } from "../config/grading.js";
import { checkPermission, authorize } from "../middleware/auth.js";
import {
  register,
  writeRegister,
  transcript,
  weekly,
  schedule,
  history,
} from "../services/teaching.js";
import { validate, ok, fail } from "../utils/http.js";
export const teaching = Router();
const day = z.number().int().min(1).max(7);
const period = z.number().int().min(1).max(16);
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const date = z.iso.date().refine((d) => d <= today(), "Attendance cannot be recorded in advance.");
const status = z.enum(["Present", "Absent", "Excused"]);
const version = z.number().int().nonnegative();
const row = { student: id, version: version.nullable() };
const marks = {
  internal: z.number().int().min(0).max(policy.internal).nullable(),
  external: z.number().int().min(0).max(policy.external).nullable(),
};
function page(sort, extra = {}) {
  return z.strictObject({
    q: z.string().trim().max(80).default(""),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    size: z.coerce.number().int().min(1).max(50).default(20),
    sort: z.enum(sort).default(sort[0]),
    order: z.enum(["asc", "desc"]).default("asc"),
    ...extra,
  });
}
const list = (schema, handle) => async (req, res) => {
  const query = schema.safeParse(req.query);
  if (!query.success) fail(400, query.error.issues[0].message);
  ok(res, await handle(req.user, query.data));
};
const staff = authorize("super_admin", "admin", "hod", "faculty");
const gradeFilter = z.enum(["Passed", "F", "Pending"]).optional();
for (const kind of ["attendance", "marks"]) {
  const path = "/" + kind;
  const attendance = kind === "attendance";
  const read = checkPermission(kind, "read");
  const details = attendance ? { date, period: z.coerce.number().int().min(1).max(16) } : {};
  const studentQuery = page(["semester", "name", "code", attendance ? "percent" : "total"], {
    semester: z.coerce.number().int().min(1).max(16).optional(),
    program: z.string().max(20).optional(),
    filter: attendance ? z.enum(["Low", "Other"]).optional() : gradeFilter,
  });
  teaching.get(
    path + "/mine",
    read,
    authorize("student"),
    list(studentQuery, (actor, query) => transcript(actor, kind, query)),
  );
  teaching.get(
    path,
    read,
    staff,
    list(
      page(["rollNumber", "name", attendance ? "percent" : "total"], {
        course: id,
        ...details,
        filter: attendance
          ? z.enum(["Present", "Absent", "Excused", "Unmarked", "Low"]).optional()
          : gradeFilter,
      }),
      (actor, query) => register(actor, kind, query),
    ),
  );
  const record = z.strictObject({ ...row, ...(attendance ? { status } : marks) });
  teaching.post(
    path,
    staff,
    checkPermission(kind, "create"),
    checkPermission(kind, "update"),
    validate(
      z.strictObject({
        course: id,
        ...(attendance ? { date, period } : {}),
        rows: z.array(record).min(1).max(50),
      }),
    ),
    async (req, res) => ok(res, await writeRegister(req.user, kind, req.body)),
  );
}
teaching.get(
  "/attendance/history",
  checkPermission("attendance", "read"),
  list(page(["date", "period"], { course: id, filter: status.optional() }), history),
);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const fields = {
  course: id,
  day,
  start: clock,
  end: clock,
  room: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .transform((s) => s.toUpperCase().replace(/\s+/g, " ")),
};
function slotId(req, res, next) {
  if (!id.safeParse(req.params.id).success) fail(400, "Invalid class ID.");
  next();
}
teaching.get(
  "/timetable",
  checkPermission("timetable", "read"),
  list(
    page(["week", "name", "room", "faculty"], {
      day: z.coerce.number().int().min(1).max(7).optional(),
      course: id.optional(),
    }),
    weekly,
  ),
);
for (const method of ["post", "patch"]) {
  const create = method === "post";
  teaching[method](
    create ? "/timetable" : "/timetable/:id",
    checkPermission("timetable", create ? "create" : "update"),
    ...(create ? [] : [slotId]),
    validate(
      z
        .strictObject({ ...fields, ...(create ? {} : { version }) })
        .refine((d) => d.end > d.start, "End time must be after start time."),
    ),
    async (req, res) =>
      ok(res, await schedule(req.user, req.body, req.params.id), create ? 201 : 200),
  );
}
teaching.delete(
  "/timetable/:id",
  checkPermission("timetable", "delete"),
  slotId,
  validate(z.strictObject({ version })),
  async (req, res) => ok(res, await schedule(req.user, req.body, req.params.id, true)),
);
