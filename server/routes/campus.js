import { Router } from "express";
import { z } from "zod";
import { id } from "../config/academicValidation.js";
import { checkPermission } from "../middleware/auth.js";
import { kinds, states } from "../models/Campus.js";
import { catalog, manage, libraryReport } from "../services/campus.js";
import { mutate } from "../services/registrar.js";
import { validate, ok, fail } from "../utils/http.js";
export const campus = Router();
campus.get("/campus/library/report", checkPermission("campus", "manage"), async (req, res) =>
  ok(res, await libraryReport()),
);
const kind = z.enum(kinds);
const pickup = z.string().trim().min(1).max(100).optional();
const unit = z.number().int().min(1).max(1000).optional();
const common = {
  kind,
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(80).default(""),
  order: z.enum(["asc", "desc"]).default("asc"),
};
const query = z.discriminatedUnion("view", [
  z.strictObject({
    ...common,
    view: z.literal("catalog"),
    report: z.literal("all").optional(),
    filter: z.enum(["Available", "Full", "Archived", "On shelf", "All loaned"]).optional(),
    match: z.enum(["Any", "All"]).optional(),
    field: z.enum(["name", "author", "publisher", "subject", "isbn", "code"]).optional(),
    sort: z.enum(["name", "code", "capacity", "createdAt"]).default("name"),
  }),
  z.strictObject({
    ...common,
    view: z.literal("activity"),
    filter: z.enum([...states, "Overdue", "Transfers"]).optional(),
    sort: z.enum(["createdAt", "due", "status", "unit"]).default("createdAt"),
  }),
]);
campus.get("/campus", checkPermission("campus", "read"), async (req, res) => {
  const result = query.safeParse(req.query);
  if (!result.success) fail(400, "Invalid service query.");
  if (result.data.report && (req.user.role === "student" || result.data.kind === "Library"))
    fail(403, "Office occupancy reports only.");
  ok(res, await catalog(req.user, result.data));
});
const text = (n) => z.string().trim().min(1).max(n);
const detail = {
  ...Object.fromEntries(
    ["author", "publisher", "edition", "isbn", "subject", "branch", "rack"].map((k) => [
      k,
      z.string().trim().max(90).optional(),
    ]),
  ),
  name: text(120),
  details: text(400),
  capacity: z.number().int().min(1).max(1000),
  dailyFine: z.number().int().min(0).max(1000).optional(),
  stops: z
    .array(
      z
        .string()
        .trim()
        .max(100)
        .regex(
          /^([01]\d|2[0-3]):[0-5]\d [^\s\r\n][^\r\n]*$/,
          "Use HH:MM followed by the stop name.",
        ),
    )
    .max(50)
    .optional(),
};
const version = z.number().int().nonnegative();
const due = z.iso.date();
const actions = {
  create: [
    "manage",
    {
      kind,
      code: text(32).regex(/^[a-z0-9_-]+$/i, "Use letters, numbers, hyphens or underscores."),
      ...detail,
    },
  ],
  edit: ["manage", { version, ...detail }],
  archive: ["manage", { version }],
  request: ["request", { version, pickup }],
  transfer: ["request", { version, pickup, previous: id }],
  cancel: ["request", { version }],
  assign: ["allocate", { version, due, unit, pickup, email: z.email().max(254).toLowerCase() }],
  approve: ["allocate", { version, due, unit }],
  decline: ["allocate", { version, decision: text(240) }],
  renew: ["allocate", { version, due }],
  close: ["allocate", { version }],
  fine: ["manage", { version }],
};
for (const [action, [permission, fields]] of Object.entries(actions)) {
  campus.post(
    action === "create" ? "/campus" : "/campus/:id/" + action,
    checkPermission("campus", permission),
    validate(z.strictObject(fields)),
    async (req, res) => {
      if (action !== "create" && !id.safeParse(req.params.id).success)
        fail(400, "Invalid identifier.");
      const data = await mutate(async () => ({
        id: (await manage(req.user, action, req.params.id, req.body)).id,
      }));
      ok(res, data, action === "create" ? 201 : 200);
    },
  );
}
