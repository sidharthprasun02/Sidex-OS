import { Router } from "express";
import { z } from "zod";
import { checkPermission } from "../middleware/auth.js";
import { id } from "../config/academicValidation.js";
import { ok, fail, validate } from "../utils/http.js";
import { register, updateLecture } from "../services/lectures.js";
export const lectures = Router();
const date = z.iso.date().refine((d) => d >= "2000-01-01" && d < "2200-01-01");
const query = z.strictObject({
  date,
  q: z.string().trim().max(80).default(""),
  filter: z.enum(["Scheduled", "Covered", "Uncovered", "Completed", "Unmarked"]).optional(),
  sort: z.enum(["when", "department", "instructor", "code", "status"]).default("when"),
  order: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().positive().max(100000).default(1),
  size: z.coerce.number().int().positive().max(50).default(20),
  report: z.literal("all").optional(),
});
lectures.get("/", checkPermission("desk", "report"), async (req, res) => {
  const p = query.safeParse(req.query);
  if (!p.success) fail(400, "Invalid lecture filters.");
  ok(res, await register(req.user, p.data));
});
const common = { slot: id, date, version: z.number().int().nonnegative().nullable() };
for (const [action, fields] of Object.entries({
  cover: {
    period: z.number().int().min(1).max(16).optional(),
    email: z.email().max(254).toLowerCase().nullable(),
  },
  complete: {
    period: z.number().int().min(1).max(16).optional(),
    topic: z.string().trim().min(3).max(300),
  },
})) {
  lectures.post(
    "/" + action,
    checkPermission("desk", action),
    validate(z.strictObject({ ...common, ...fields })),
    async (req, res) => ok(res, await updateLecture(req.user, req.body, action === "cover")),
  );
}
