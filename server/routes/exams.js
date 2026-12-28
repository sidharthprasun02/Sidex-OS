import { Router } from "express";
import { z } from "zod";
import { id } from "../config/academicValidation.js";

import { phases } from "../models/Teaching.js";
import { checkPermission } from "../middleware/auth.js";
import { ok, fail, validate } from "../utils/http.js";
import {
  resultBatch,
  admissionCard,
  examList,
  roster,
  schedule,
  changeExam,
  seating,
} from "../services/exams.js";
export const exams = Router();
const allow = (action) => checkPermission("exams", action);
const version = z.number().int().nonnegative();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max) => z.string().trim().min(1).max(max);
const query = z.strictObject({
  exam: id.optional(),
  q: z.string().trim().max(80).default(""),
  size: z.coerce.number().int().min(1).max(50).default(20),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  order: z.enum(["asc", "desc"]).default("asc"),
  sort: z.enum(["date", "code", "room", "seat", "name", "rollNumber", "total"]).default("date"),
  filter: z.enum([...phases, "Held", "Requests", "Incomplete", "Duties"]).optional(),
});
exams.get("/exams", allow("read"), async (req, res) => {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) fail(400, "Invalid exam search.");
  const q = parsed.data;
  if (q.filter === "Duties" && (req.user.role !== "faculty" || q.exam))
    fail(403, "Faculty duties only.");
  if (q.exam && req.user.role === "student") fail(403, "Staff roster only.");
  ok(res, q.exam ? await roster(req.user, q.exam, q) : await examList(req.user, q));
});
exams.post(
  "/exams",
  allow("schedule"),
  validate(
    z
      .strictObject({
        course: id,
        source: id.optional(),
        supplement: id.optional(),
        opens: z.iso.date().optional(),
        closes: z.iso.date().optional(),
        requireClearance: z.boolean().optional(),
        checkAttendance: z.boolean().optional(),
        internalMax: z.number().int().min(1).max(99).optional(),
        version: version.nullable(),
        examType: text(48).optional(),
        title: text(90),
        date: z.iso.date(),
        start: clock,
        end: clock,
        room: text(48).transform((s) => s.toUpperCase().replace(/\s+/g, " ")),
        capacity: z.number().int().min(1).max(2000),
        invigilatorEmail: z.email().max(254).toLowerCase().nullable().optional(),
      })
      .refine((x) => x.start < x.end, "End time must follow start time."),
  ),
  async (req, res) => ok(res, await schedule(req.user, req.body)),
);
for (const release of [true, false])
  exams.post(
    release ? "/exams/results/publish" : "/exams/results/summary",
    allow(release ? "publish" : "report"),
    validate(
      z.strictObject({
        papers: z
          .array(z.strictObject({ exam: id, version }))
          .min(1)
          .max(40)
          .refine((arr) => new Set(arr.map((r) => r.exam.toLowerCase())).size === arr.length),
      }),
    ),
    async (req, res) => ok(res, await resultBatch(req.user, { papers: req.body.papers, release })),
  );
exams.param("id", (req, res, next, value) => {
  if (!id.safeParse(value).success) fail(400, "Invalid exam ID.");
  next();
});
exams.get("/exams/:id/card", allow("request"), async (req, res) =>
  ok(res, await admissionCard(req.user, req.params.id)),
);
exams.get("/exams/:id/seating", allow("report"), async (req, res) =>
  ok(res, await seating(req.user, req.params.id)),
);
exams.get("/exams/:id/report", allow("report"), async (req, res) =>
  ok(res, await roster(req.user, req.params.id)),
);
const scores = {
  student: id,
  internal: z.number().int().min(0).max(99),
  external: z.number().int().min(0).max(99),
};
const actions = {
  apply: {},
  decide: { student: id, decision: z.enum(["Approved", "Detained"]), note: text(300).min(8) },
  score: scores,
  submit: {},
  approve: { note: text(500).optional() },
  return: { note: text(500).optional() },
  backlog: {},
  withdraw: {},
  release: { publishAt: z.iso.datetime().nullable() },
  publish: {},
  hold: { student: id, held: z.boolean() },
  request: { note: text(500) },
  resolve: { ...scores, note: text(500) },
  cancel: {},
};
for (const [action, fields] of Object.entries(actions)) {
  exams.post(
    "/exams/:id/" + action,
    allow(
      {
        apply: "request",
        decide: "approve",
        backlog: "request",
        withdraw: "request",
        release: "publish",
        return: "approve",
        cancel: "schedule",
      }[action] || action,
    ),
    validate(z.strictObject({ version, ...fields })),
    async (req, res) => ok(res, await changeExam(req.user, req.params.id, action, req.body)),
  );
}
