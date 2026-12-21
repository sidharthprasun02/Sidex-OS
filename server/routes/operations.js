import { attachment, learning } from "./learning.js";
import { Router } from "express";
import { broadcast } from "../services/push.js";
import {
  requestCredit,
  reviewCredit,
  recordPayment,
  financialReport,
  requestReversal,
  decideReversal,
} from "../services/finance.js";
import { z } from "zod";
import { roles } from "../config/permissions.js";
import { id } from "../config/academicValidation.js";
import { checkPermission } from "../middleware/auth.js";
import { validate, fail, ok } from "../utils/http.js";
import { Assignment, Invoice, Submission, Notice } from "../models/Operations.js";
import { Department } from "../models/Academic.js";
import { User } from "../models/User.js";
import { mutate, target } from "../services/registrar.js";
import { assignmentFor, list, today, statuses } from "../services/operations.js";
export const operations = Router();
operations.use(learning);
const resources = {
  fees: [statuses, ["due", "amount", "title"]],
  notices: [["Course", "General", "Important"], ["title"]],
  assignments: [
    ["Open", "Closed"],
    ["due", "title"],
  ],
  submissions: [["Pending", "Reviewed"], ["score"]],
  audit: [
    [
      "fees",
      "terms",
      "administration",
      "exams",
      "campus",
      "careers",
      "family",
      "notifications",
      "notices",
      "assignments",
      "submissions",
      "users",
      "departments",
      "programs",
      "courses",
      "enrollments",
      "attendance",
      "marks",
      "timetable",
    ],
    ["name", "resource"],
  ],
};
for (const [key, [filters, sorts]] of Object.entries(resources)) {
  const query = z.strictObject({
    q: z.string().trim().max(80).default(""),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    size: z.coerce.number().int().min(1).max(50).default(20),
    filter: z.enum(filters).optional(),
    sort: z.enum(["createdAt", ...sorts]).default("createdAt"),
    order: z.enum(["asc", "desc"]).default("desc"),
    ...(key === "submissions" ? { assignment: id } : {}),
  });
  operations.get(
    "/" + key,
    checkPermission(key === "submissions" ? "assignments" : key, "read"),
    async (req, res) => {
      const parsed = query.safeParse(req.query);
      if (!parsed.success) fail(400, "Invalid list parameters.");
      const result = await list(req.user, key, parsed.data);
      if (key === "fees" && res.locals.demoCheckout) result.demoCheckout = true;
      ok(res, result);
    },
  );
}
function write(method, path, permission, fields, handler) {
  const resource = path.split("/")[1];
  operations[method](
    path,
    checkPermission(resource === "submissions" ? "assignments" : resource, permission),
    validate(z.strictObject(fields)),
    async (req, res) => {
      if (path.includes(":id") && !id.safeParse(req.params.id).success)
        fail(400, "Invalid identifier.");
      const result = await mutate(async () => {
        const record = await handler(req.user, req.body, req.params.id);
        return { id: record.id };
      });
      ok(res, result, method === "post" ? 201 : 200);
    },
  );
}
const title = z.string().trim().min(2).max(120),
  body = z.string().trim().min(1).max(3000),
  due = z.iso.date(),
  amount = z.number().int().min(1).max(1000000000);
operations.post(
  "/fees/:id/demo-checkout",
  (req, res, next) => {
    if (!res.locals.demoCheckout) fail(404, "Endpoint unavailable.");
    next();
  },
  checkPermission("fees", "request"),
  validate(z.strictObject({ amount, attempt: z.uuid(), outcome: z.enum(["Success", "Declined"]) })),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid invoice.");
    const result = await mutate(async () => {
      const invoice = await Invoice.findOne({ _id: req.params.id, student: req.user._id });
      if (!invoice) fail(404, "Invoice unavailable.");
      const reference = "DEMO-" + req.body.attempt.toUpperCase();
      if (req.body.outcome === "Declined") fail(409, "Test payment declined. No balance change.");
      recordPayment(invoice, { amount: req.body.amount, reference }, req.user);
      await invoice.save();
      return { id: invoice.id, reference };
    });
    ok(res, result, 201);
  },
);
write(
  "post",
  "/fees",
  "create",
  {
    title,
    due,
    amount,
    email: z.email().max(254).toLowerCase(),
    lines: z
      .array(z.strictObject({ label: z.string().trim().min(1).max(64), amount }))
      .min(1)
      .max(12)
      .optional(),
  },
  async (user, { email, ...fields }) => {
    if (fields.lines && fields.lines.reduce((sum, l) => sum + l.amount, 0) !== fields.amount)
      fail(400, "Fee breakdown must match the invoice total.");
    const student = await User.findOne({ role: "student", email, active: true });
    if (!student) fail(400, "Enter an active student’s college email.");
    return Invoice.create({ ...fields, student: student._id });
  },
);
write(
  "post",
  "/fees/:id/payments",
  "update",
  { amount, reference: z.string().trim().min(2).max(64).toUpperCase() },
  async (user, data, key) => {
    const invoice = await Invoice.findById(key);
    if (!invoice) fail(404, "Invoice unavailable.");
    recordPayment(invoice, data, user);
    return invoice.save();
  },
);
const explanation = z.string().trim().min(5).max(240);
write(
  "post",
  "/fees/:id/reversals",
  "reverse",
  { payment: id, amount, reason: explanation },
  requestReversal,
);
write(
  "post",
  "/fees/:id/reversal-review",
  "authorizeReversal",
  { reversal: id, approve: z.boolean(), decision: explanation },
  decideReversal,
);
write("delete", "/fees/:id", "delete", {}, async (user, data, key) => {
  const row = await Invoice.findOneAndDelete({
    _id: key,
    paid: 0,
    "payments.0": { $exists: false },
    "requests.0": { $exists: false },
  });
  if (!row) fail(409, "Only invoices without payments or applications can be removed.");
  return row;
});
write(
  "post",
  "/fees/:id/request",
  "request",
  {
    kind: z.enum(["Transfer", "Scholarship"]),
    amount,
    detail: z.string().trim().min(3).max(120),
    scheme: id.optional(),
  },
  requestCredit,
);
write(
  "post",
  "/fees/:id/review",
  "review",
  { request: id, approve: z.boolean(), decision: z.string().trim().min(2).max(180) },
  reviewCredit,
);
operations.get("/fees/report", checkPermission("fees", "report"), async (req, res) =>
  ok(res, await financialReport()),
);
write(
  "post",
  "/assignments",
  "create",
  { course: id, title, body, attachment, due, maximum: z.number().int().min(1).max(1000) },
  async (user, data) => {
    await target("courses", data.course, user);
    if (data.due < today()) fail(400, "Choose today or a later date.");
    return Assignment.create({ ...data, author: user._id });
  },
);
write("delete", "/assignments/:id", "delete", {}, async (user, data, key) => {
  const row = await assignmentFor(user, key);
  if (await Submission.exists({ assignment: key }))
    fail(409, "Assignments with submissions must be retained.");
  return row.deleteOne().then(() => row);
});
write(
  "post",
  "/assignments/:id/submit",
  "submit",
  { body, attachment },
  async (user, data, key) => {
    const task = await assignmentFor(user, key);
    if (task.due < today()) fail(409, "The submission deadline has passed.");
    return Submission.create({ ...data, assignment: key, student: user._id });
  },
);
write(
  "patch",
  "/submissions/:id/review",
  "update",
  { score: z.number().int().min(0), feedback: body, version: z.number().int().min(0) },
  async (user, data, key) => {
    const row = await Submission.findById(key);
    if (!row) fail(404, "Submission unavailable.");
    const task = await assignmentFor(user, String(row.assignment));
    if (data.score > task.maximum) fail(400, "Score exceeds the assignment maximum.");
    if (data.version !== row.__v) fail(409, "Review changed. Reload before saving.");
    row.set({ score: data.score, feedback: data.feedback, reviewer: user._id });
    row.increment();
    return row.save();
  },
);
write(
  "post",
  "/notices",
  "create",
  {
    meetingDate: z.iso.date().optional(),
    important: z.boolean().optional(),
    expires: z.iso
      .date()
      .refine((value) => value >= today(), "Choose today or later.")
      .optional(),
    title,
    body,
    course: id.optional(),
    role: z.enum(roles).optional(),
    department: id.optional(),
    batch: z.number().int().min(1900).max(2200).optional(),
  },
  async (user, data) => {
    if (user.role === "faculty" && !data.course) fail(403, "Select an assigned course.");
    if (data.course) {
      await target("courses", data.course, user);
      if (data.role || data.department || data.batch)
        fail(400, "Course notices target the class only.");
    } else {
      if (user.role === "hod") {
        if (!user.department || (data.department && data.department !== String(user.department)))
          fail(403, "Outside your department.");
        data.department = user.department;
      }
      if (data.department && !(await Department.exists({ _id: data.department })))
        fail(400, "Invalid department.");
      if (data.batch && data.role && data.role !== "student")
        fail(400, "Batches apply only to students.");
    }
    if (
      data.meetingDate &&
      (data.role !== "parent" || data.meetingDate < today() || data.expires < data.meetingDate)
    )
      fail(400, "Choose a future parent meeting on or before the notice expiry.");
    const notice = await Notice.create({ ...data, author: user._id });
    void broadcast(notice).catch(() => console.warn("Campus alerts unavailable"));
    return notice;
  },
);
write("delete", "/notices/:id", "delete", {}, async (user, data, key) => {
  const row = await Notice.findOneAndDelete({
    _id: key,
    ...(["admin", "super_admin"].includes(user.role) ? {} : { author: user._id }),
  });
  if (!row) fail(404, "Notice unavailable.");
  return row;
});
