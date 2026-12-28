import { demands } from "./demands.js";
import { attachment, learning } from "./learning.js";
import { feePlans } from "./feePlans.js";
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
import { Department, Enrollment } from "../models/Academic.js";
import { cohort } from "../services/teaching.js";
import { User } from "../models/User.js";
import { mutate, target } from "../services/registrar.js";
import { assignmentFor, list, today, statuses } from "../services/operations.js";
export const operations = Router();
operations.use(learning, demands);
operations.use(feePlans);
operations.post(
  "/fees/statement/compare",
  checkPermission("fees", "report"),
  validate(
    z.strictObject({
      lines: z
        .array(
          z.strictObject({
            reference: z.string().trim().min(2).max(64),
            amount: z.number().int().min(1).max(1000000000),
          }),
        )
        .min(1)
        .max(100),
    }),
  ),
  async (req, res) => {
    const { lines } = req.body;
    const refs = lines.map((r) => r.reference);
    if (new Set(refs).size !== refs.length) fail(400, "Use each payment reference once.");
    const docs = await Invoice.find({ "payments.reference": { $in: refs } })
      .select("payments reversals")
      .lean();
    const entries = new Map();
    for (const doc of docs)
      for (const p of doc.payments) {
        const reversed = doc.reversals
          .filter((v) => v.status === "Approved" && v.payment.equals(p._id))
          .reduce((n, r) => n + r.amount, 0);
        entries.set(p.reference, {
          gross: p.amount,
          reversed,
          net: p.amount - reversed,
          method: p.method,
        });
      }
    const items = lines.map(({ reference, amount }) => {
      const entry = entries.get(reference);
      const status = !entry
        ? "Missing"
        : entry.method === "Demo"
          ? "Simulated"
          : entry.net !== amount
            ? "Mismatch"
            : "Matched";
      return { reference, amount, ...entry, status };
    });
    ok(res, { items, matched: items.filter((i) => i.status === "Matched").length });
  },
);
const resources = {
  fees: [statuses, ["due", "amount", "title"]],
  notices: [["Course", "General", "Important"], ["title"]],
  assignments: [
    [
      "Open",
      "Closed",
      "Upcoming",
      "Pending",
      "Submitted",
      "Overdue",
      "Late submitted",
      "Evaluated",
      "Resubmission required",
      "Exempted",
    ],
    ["due", "title"],
  ],
  submissions: [
    ["Pending", "Reviewed", "Re-evaluation requested", "Resubmission required", "Late submitted"],
    ["score"],
  ],
  audit: [
    [
      "fees",
      "services",
      "questions",
      "registration",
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
      "desk",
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
      if (key === "fees" && res.locals.onlineCheckout) result.onlineCheckout = true;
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
      const prior = invoice.payments.find((p) => p.reference === reference);
      if (prior) {
        if (prior.amount !== req.body.amount || prior.method !== "Demo")
          fail(409, "Payment attempt changed.");
        return { id: invoice.id, reference, replayed: true };
      }
      recordPayment(invoice, { amount: req.body.amount, reference, method: "Demo" }, req.user);
      await invoice.save();
      return { id: invoice.id, reference };
    });
    ok(res, result, result.replayed ? 200 : 201);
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
    const department = await Department.findById(student.department).select("name").lean();
    return Invoice.create({ ...fields, student: student._id, departmentName: department?.name });
  },
);
write(
  "post",
  "/fees/:id/payments",
  "update",
  {
    amount,
    method: z
      .enum(["Cash", "Bank transfer", "UPI", "Card", "Net banking", "Cheque", "Other"])
      .optional(),
    reference: z.string().trim().min(2).max(64).toUpperCase(),
  },
  async (user, data, key) => {
    const invoice = await Invoice.findById(key);
    if (!invoice) fail(404, "Invoice unavailable.");
    if (await Invoice.exists({ "cheques.reference": data.reference }))
      fail(409, "Reference already used for a cheque.");
    if (data.method === "Cheque") {
      if (
        data.amount > invoice.amount - invoice.paid - (invoice.aid || 0) ||
        (await Invoice.exists({ "payments.reference": data.reference }))
      )
        fail(409, "Check the balance and cheque number.");
      invoice.cheques.push({
        reference: data.reference,
        amount: data.amount,
        receivedBy: user._id,
      });
    } else recordPayment(invoice, data, user);
    return invoice.save();
  },
);
write(
  "post",
  "/fees/:id/cheques",
  "authorizeReversal",
  { cheque: id, state: z.enum(["Cleared", "Bounced"]), note: z.string().trim().min(5).max(240) },
  async (user, data, key) => {
    const invoice = await Invoice.findById(key);
    const cheque = invoice?.cheques.id(data.cheque);
    if (!cheque || cheque.state !== "Pending")
      fail(409, "Cheque unavailable or already reconciled.");
    if (cheque.receivedBy.equals(user._id)) fail(403, "Independent reviewer required.");
    if (data.state === "Cleared")
      recordPayment(
        invoice,
        { amount: cheque.amount, method: "Cheque", reference: cheque.reference },
        user,
      );
    cheque.set({ reviewer: user._id, reviewed: new Date(), state: data.state, note: data.note });
    return invoice.save();
  },
);
const explanation = z.string().trim().min(5).max(240);
write(
  "post",
  "/fees/:id/reversals",
  "reverse",
  {
    payment: id,
    amount,
    reason: explanation,
    kind: z.enum(["Correction", "Refund"]).default("Correction"),
  },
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
    plan: null,
    "onlineOrders.0": { $exists: false },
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
const file = z
  .strictObject({
    name: z
      .string()
      .max(80)
      .regex(/^[\w][\w .-]*\.txt$/i),
    text: z
      .string()
      .min(1)
      .max(16384)
      .refine(
        (s) => Buffer.byteLength(s) <= 16384 && !/[\p{Cc}\uFFFD]/u.test(s.replace(/[\n\r\t]/g, "")),
      ),
  })
  .optional();
operations.get(
  "/submissions/:id/history",
  checkPermission("assignments", "read"),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid submission.");
    const row = await Submission.findOne({
      _id: req.params.id,
      ...(req.user.role === "student" ? { student: req.user._id } : {}),
    })
      .select("assignment history")
      .lean();
    if (!row) fail(404, "Submission unavailable.");
    await assignmentFor(req.user, String(row.assignment));
    ok(res, row.history || []);
  },
);
const version = z.number().int().min(0);
function archive(row, event) {
  if (row.history.length >= 25) fail(409, "History limit reached. Contact the office.");
  const snapshot = row.toObject();
  for (const key of ["history", "student", "assignment", "createdAt", "updatedAt", "__v", "_id"])
    delete snapshot[key];
  row.history.push({
    ...snapshot,
    submittedAt: row.submittedAt || row.createdAt,
    event,
    at: new Date(),
  });
  row.increment();
}
write(
  "post",
  "/assignments",
  "create",
  {
    course: id,
    title,
    body,
    attachment,
    file,
    due,
    opens: due.optional(),
    allowLate: z.boolean().optional(),
    rubric: z
      .array(
        z.strictObject({
          label: z.string().trim().min(1).max(80),
          points: z.number().int().min(1).max(1000),
        }),
      )
      .max(12)
      .optional(),
    maximum: z.number().int().min(1).max(1000),
  },
  async (user, data) => {
    await target("courses", data.course, user);
    if (data.due < today()) fail(400, "Choose today or a later date.");
    if (data.opens > data.due) fail(400, "Opening date must not follow the deadline.");
    if (data.rubric?.length && data.rubric.reduce((s, r) => s + r.points, 0) !== data.maximum)
      fail(400, "Rubric points must add up to the maximum.");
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
  { body, attachment, file, version: version.optional() },
  async (user, data, key) => {
    const task = await assignmentFor(user, key);
    if (task.exemptions.some((x) => x.student.equals(user._id)) || task.opens > today())
      fail(409, "This assignment is not open for you.");
    const late = task.due < today();
    if (late && !task.allowLate) fail(409, "The submission deadline has passed.");
    const existing = await Submission.findOne({ assignment: key, student: user._id });
    const answer = {
      body: data.body,
      attachment: data.attachment,
      file: data.file,
      late,
      submittedAt: new Date(),
    };
    if (!existing) return Submission.create({ ...answer, assignment: key, student: user._id });
    if (!existing.revision || data.version !== existing.__v)
      fail(409, "Submission changed or already received.");
    archive(existing, "Resubmitted");
    existing.set({ ...answer, revision: false, feedback: undefined, reviewer: undefined });
    return existing.save();
  },
);
write(
  "patch",
  "/submissions/:id/review",
  "update",
  {
    score: z.number().int().min(0).optional(),
    marks: z.array(z.number().int().min(0)).max(12).optional(),
    revision: z.boolean().optional(),
    feedback: body,
    version,
  },
  async (user, data, key) => {
    const row = await Submission.findById(key);
    if (!row) fail(404, "Submission unavailable.");
    const task = await assignmentFor(user, String(row.assignment));
    if (row.revision) fail(409, "Awaiting a new answer.");
    if (data.revision) {
      if (task.due < today() && !task.allowLate)
        fail(409, "Extend the deadline before requesting a revision.");
      if (data.score != null || data.marks) fail(400, "Request a revision without a grade.");
    } else if (task.rubric.length) {
      if (
        data.marks?.length !== task.rubric.length ||
        task.rubric.some((r, i) => data.marks[i] > r.points)
      )
        fail(400, "Check each rubric score.");
      data.score = data.marks.reduce((a, b) => a + b, 0);
    } else if (data.marks || data.score == null || data.score > task.maximum)
      fail(400, "Enter a valid score within the assignment maximum.");
    if (data.version !== row.__v) fail(409, "Review changed. Reload before saving.");
    archive(row, data.revision ? "Revision requested" : "Evaluated");
    row.set({
      score: data.score,
      marks: data.marks,
      revision: !!data.revision,
      request: undefined,
      feedback: data.feedback,
      reviewer: user._id,
    });
    return row.save();
  },
);
write(
  "post",
  "/submissions/:id/recheck",
  "submit",
  { reason: body, version },
  async (user, data, key) => {
    const row = await Submission.findOne({ _id: key, student: user._id });
    if (!row) fail(404, "Submission unavailable.");
    await assignmentFor(user, String(row.assignment));
    if (row.score == null || row.request || row.__v !== data.version)
      fail(409, "A current evaluation is required.");
    archive(row, "Re-evaluation requested");
    row.request = data.reason;
    return row.save();
  },
);
write(
  "post",
  "/assignments/:id/exemption",
  "update",
  { email: z.email(), reason: z.string().trim().min(1).max(300), restore: z.boolean() },
  async (user, data, key) => {
    const task = await assignmentFor(user, key);
    const course = await target("courses", String(task.course), user);
    const student = await User.findOne({ email: data.email.toLowerCase(), role: "student" });
    if (!student || !(await Enrollment.exists({ ...cohort(course), student: student._id })))
      fail(404, "Student not enrolled in this course.");
    if (await Submission.exists({ assignment: key, student: student._id }))
      fail(409, "This student has already submitted.");
    const i = task.exemptions.findIndex((x) => x.student.equals(student._id));
    if (data.restore !== i >= 0) fail(409, "Check the current exemption status.");
    if (data.restore) task.exemptions.splice(i, 1);
    else task.exemptions.push({ student: student._id, reason: data.reason });
    return task.save();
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
