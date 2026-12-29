import { firstRegister } from "../services/firstRegisters.js";
import { corrections, requestCorrection, decideCorrection } from "../services/corrections.js";
import { Router } from "express";
import { z } from "zod";
import { id } from "../config/academicValidation.js";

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
  internal: z.number().int().min(0).max(99).nullable(),
  external: z.number().int().min(0).max(99).nullable(),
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
    list(studentQuery, (actor, query) => transcript(actor, kind, query, { calendar: true })),
  );
  teaching.get(
    path,
    read,
    staff,
    list(
      page(["rollNumber", "name", attendance ? "percent" : "total"], {
        course: id,
        ...details,
        ...(attendance ? { size: z.coerce.number().int().min(1).max(60).default(20) } : {}),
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
        rows: z
          .array(record)
          .min(1)
          .max(attendance ? 60 : 50),
      }),
    ),
    async (req, res) =>
      ok(
        res,
        (await firstRegister(req.user, kind, req.body))
          ? { saved: req.body.rows.length }
          : await writeRegister(req.user, kind, req.body),
      ),
  );
}
const explanation = z.string().trim().min(8).max(400);
teaching.get(
  "/attendance/corrections",
  authorize("student", "faculty", "hod"),
  checkPermission("attendance", "read"),
  async (req, res) => ok(res, await corrections(req.user)),
);
teaching.post(
  "/attendance/corrections",
  checkPermission("attendance", "request"),
  validate(
    z.strictObject({ ...row, course: id, date, period, proposed: status, reason: explanation }),
  ),
  async (req, res) => ok(res, await requestCorrection(req.user, req.body), 201),
);
teaching.post(
  "/attendance/decision",
  checkPermission("attendance", "review"),
  validate(z.strictObject({ request: id, approve: z.boolean(), decision: explanation })),
  async (req, res) => ok(res, await decideCorrection(req.user, req.body)),
);
teaching.post(
  "/attendance/override",
  authorize("hod", "faculty"),
  validate(
    z.strictObject({
      course: id,
      date,
      period,
      reason: z.string().trim().min(8).max(400),
      rows: z
        .array(z.strictObject({ ...row, status }))
        .min(1)
        .max(50),
    }),
  ),
  async (req, res) => ok(res, await writeRegister(req.user, "attendance", req.body)),
);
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
      asOf: date.optional(),
      day: z.coerce.number().int().min(1).max(7).optional(),
      batch: z.coerce.number().int().min(1900).max(2200).optional(),
      program: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9_-]{1,20}$/)
        .optional(),
      semester: z.coerce.number().int().min(1).max(16).optional(),
      section: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9_-]{1,20}$/)
        .optional(),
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
