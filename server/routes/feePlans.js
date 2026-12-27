import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { FeePlan, Invoice } from "../models/Operations.js";
import { Program, Enrollment } from "../models/Academic.js";
import { checkPermission } from "../middleware/auth.js";
import { mutate } from "../services/registrar.js";
import { today } from "../services/operations.js";
import { id } from "../config/academicValidation.js";
import { validate, fail, ok } from "../utils/http.js";

export const feePlans = Router();
const categories = [
  "Tuition",
  "Hostel",
  "Transport",
  "Examination",
  "Library fine",
  "Security deposit",
];
const amount = z.number().int().min(0).max(1000000000);
const allow = checkPermission("fees", "create");
const unique = (values) => new Set(values).size === values.length;
const schema = z.strictObject({
  title: z.string().trim().min(2).max(84),
  program: z.string().trim().min(1).max(20).toUpperCase(),
  semester: z.number().int().min(1).max(16),
  batch: z.number().int().min(1900).max(2200),
  lines: z
    .array(z.strictObject({ label: z.enum(categories), amount: amount.min(1) }))
    .min(1)
    .max(categories.length),
  dates: z.array(z.iso.date()).min(1).max(12),
  lateFee: amount,
});
feePlans.post("/fees/plans", allow, validate(schema), async (req, res) => {
  const { program, dates, lines, semester, lateFee } = req.body;
  if (!unique(lines.map((l) => l.label)) || dates.some((d, i) => i > 0 && d <= dates[i - 1]))
    fail(400, "Use distinct categories and increasing due dates.");
  if (
    lines.some((l) => l.amount < dates.length) ||
    lines.reduce((a, l) => a + l.amount, lateFee) > 1e9
  )
    fail(400, "Allow at least one paisa per category per instalment and at most ₹1 crore overall.");
  ok(
    res,
    await mutate(async () => {
      const course = await Program.findOne({ code: program });
      if (!course || semester > course.semesters) fail(400, "Check the program code and semester.");
      const plan = await FeePlan.create({ ...req.body, program: course._id, author: req.user._id });
      return { id: plan.id };
    }),
    201,
  );
});
feePlans.get("/fees/plans", allow, async (req, res) => {
  const params = z
    .strictObject({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      size: z.coerce.number().int().min(1).max(50).default(10),
      q: z.string().trim().max(84).default(""),
      semester: z.coerce.number().int().min(1).max(16).optional(),
      order: z.enum(["asc", "desc"]).default("desc"),
    })
    .safeParse(req.query);
  if (!params.success) fail(400, "Invalid plan search.");
  const { page, size, q, semester, order } = params.data;
  const filter = semester ? { semester } : {};
  if (q)
    filter.$or = [
      { title: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
      { program: { $in: await Program.distinct("_id", { code: q.toUpperCase() }) } },
    ];
  const dir = order === "asc" ? 1 : -1;
  const items = await FeePlan.find(filter)
    .sort({ _id: dir })
    .skip((page - 1) * size)
    .limit(size)
    .populate("program", "code name")
    .lean();
  ok(res, { items, total: await FeePlan.countDocuments(filter), page, size });
});
const share = (n, i, count) => Math.floor(n / count) + (i < n % count ? 1 : 0);
export async function preview(planId, section) {
  const plan = await FeePlan.findById(planId)
    .populate({ path: "program", populate: { path: "department", select: "name" } })
    .lean();
  if (!plan?.program?.department) fail(404, "Fee structure or program unavailable.");
  const { program, batch, semester, dates, lines } = plan;
  const scope = { program: program._id, batch, semester, ...(section ? { section } : {}) };
  const roster = await Enrollment.find(scope)
    .sort({ rollNumber: 1 })
    .limit(201)
    .populate("student", "name active role")
    .lean();
  if (roster.length > 200) fail(400, "Choose a section with at most 200 enrollments.");
  const existing = new Set((await Invoice.distinct("student", { plan: plan._id })).map(String));
  const students = roster
    .filter((r) => r.student?.active && r.student.role === "student")
    .map((r) => ({
      student: r.student._id,
      name: r.student.name,
      roll: r.rollNumber,
      section: r.section,
      issued: existing.has(String(r.student._id)),
    }));
  const parts = dates.map((due, i) => {
    // Spread each category's remainder across successive instalments. The
    // combined instalment totals differ by at most one paisa.
    let offset = 0;
    const split = lines.map((l) => {
      const amount = share(l.amount, (i + dates.length - offset) % dates.length, dates.length);
      offset = (offset + l.amount) % dates.length;
      return { label: l.label, amount };
    });
    return {
      due,
      lines: split,
      amount: split.reduce((a, l) => a + l.amount, 0),
      title: plan.title + " · " + batch + " S" + semester + " · " + (i + 1) + "/" + dates.length,
    };
  });
  const snapshot = {
    students,
    parts,
    departmentName: program.department.name,
    lateFee: plan.lateFee,
  };
  return {
    ...snapshot,
    revision: createHash("sha256")
      .update(JSON.stringify([planId, snapshot]))
      .digest("hex"),
  };
}
const selection = { plan: id, section: z.string().trim().max(20).toUpperCase().default("") };
feePlans.post("/fees/plans/preview", allow, validate(z.strictObject(selection)), async (req, res) =>
  ok(res, await preview(req.body.plan, req.body.section)),
);
feePlans.post(
  "/fees/plans/issue",
  allow,
  validate(
    z.strictObject({
      ...selection,
      revision: z.string().length(64),
      students: z
        .array(
          z.strictObject({
            student: id,
            concession: amount,
            scholarship: amount,
            note: z.string().trim().max(120),
          }),
        )
        .min(1)
        .max(200),
    }),
  ),
  async (req, res) => {
    const { plan, section, revision, students } = req.body;
    if (!unique(students.map((r) => r.student))) fail(400, "Duplicate student.");
    const result = await mutate(async () => {
      const current = await preview(plan, section);
      if (current.revision !== revision)
        fail(409, "Roster or invoice status changed. Preview again.");
      const invoices = [];
      for (const r of students) {
        const student = current.students.find((s) => String(s.student) === r.student);
        if (!student || student.issued) fail(409, "Student unavailable or already billed.");
        if ((r.concession || r.scholarship) && !r.note) fail(400, "Provide a credit reason.");
        let concession = r.concession,
          aid = r.scholarship;
        for (const [i, part] of current.parts.entries()) {
          const discount = Math.min(concession, part.amount);
          const amount = part.amount - discount;
          const credit = Math.min(amount, aid);
          concession -= discount;
          aid -= credit;
          invoices.push({
            ...part,
            plan,
            instalment: i + 1,
            student: r.student,
            departmentName: current.departmentName,
            amount,
            concession: discount,
            aid: credit,
            creditNote: r.note,
            lateFee: current.lateFee,
          });
        }
        if (concession || aid) fail(400, "Credits exceed the plan.");
      }
      await Invoice.insertMany(invoices, { ordered: true });
      return { id: plan, saved: invoices.length };
    });
    ok(res, result, 201);
  },
);
feePlans.post(
  "/fees/:id/late-fee",
  checkPermission("fees", "update"),
  validate(z.strictObject({})),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid invoice.");
    ok(
      res,
      await mutate(async () => {
        const row = await Invoice.findById(req.params.id);
        if (
          !row?.lateFee ||
          row.lateAppliedAt ||
          row.due >= today() ||
          row.amount <= row.paid + row.aid
        )
          fail(409, "Only overdue, unpaid instalments without a prior late fee qualify.");
        row.lines.push({ label: "Late fee", amount: row.lateFee });
        row.amount += row.lateFee;
        row.lateAppliedAt = new Date();
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
