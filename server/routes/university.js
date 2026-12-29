import { propose, decide, queue } from "../services/placement.js";
import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { Duty, Intake, activeDuty } from "../models/Duty.js";
import { Course, Department, Enrollment, Program, StudentIdentity } from "../models/Academic.js";
import { User } from "../models/User.js";
import { Exam, RegisterChange } from "../models/Teaching.js";
import { Registration, Admission } from "../models/Registry.js";
import { FeePlan, Invoice } from "../models/Operations.js";
import { id, forms } from "../config/academicValidation.js";
import { academicEscalation, delegatedDuties } from "../config/permissions.js";
import { reserved } from "../models/SectionMove.js";
import { cancelTransfer, transfer } from "../services/transfers.js";
import { authorize, checkPermission } from "../middleware/auth.js";
import { fail, ok, validate } from "../utils/http.js";
import { mutate, savePerson } from "../services/registrar.js";
import { today } from "../services/operations.js";
import { preview } from "./feePlans.js";
export const university = Router();
const admin = authorize("super_admin");
const reason = z.string().trim().min(8).max(300);
const body = (fields) => validate(z.strictObject(fields));
const section = forms.enrollments.shape.section;
const staff = authorize("super_admin", "accountant", "faculty");
university.get("/", staff, async (req, res) => {
  const manager = req.user.role === "super_admin";
  const filter = manager
    ? { revokedAt: null, expiry: { $gt: new Date() } }
    : activeDuty(req.user, req.user.role === "faculty" ? "acting_hod" : "finance_enrolment");
  const duties = await Duty.find(filter)
    .sort({ _id: -1 })
    .limit(100)
    .populate("department", "name")
    .populate("holder", "name")
    .lean();
  const data = { duties, academicEscalation };
  if (manager) {
    data.departments = await Department.find().select("name").sort({ name: 1 }).limit(200);
    data.plans = await FeePlan.find({ semester: 1 })
      .sort({ _id: -1 })
      .limit(100)
      .select("title batch program")
      .populate("program", "code");
  }
  if (req.user.role === "accountant" && duties.length) {
    const programs = await Program.distinct("_id", {
      department: { $in: duties.map((d) => d.department?._id).filter(Boolean) },
    });
    data.offers = await Admission.find({
      program: { $in: programs },
      status: "Offered",
      "conversion.student": { $exists: false },
    })
      .select("name program subject")
      .sort({ _id: 1 })
      .limit(100);
    const plans = await FeePlan.distinct("_id", { program: { $in: programs }, semester: 1 });
    data.intakes = await Intake.find({ plan: { $in: plans } })
      .limit(200)
      .populate("plan", "title batch program");
  }
  ok(res, data);
});
university.post(
  "/grant",
  admin,
  body({
    email: z.email().toLowerCase(),
    department: id.optional(),
    duty: z.enum(Object.keys(delegatedDuties)),
    days: z.number().int().min(1).max(365),
    reason,
  }),
  async (req, res) => {
    const { email, department, duty, days, reason } = req.body;
    if (Boolean(delegatedDuties[duty].institution) === Boolean(department))
      fail(400, "Choose the correct duty scope.");
    ok(
      res,
      await mutate(async () => {
        const holder = await User.findOne({
          email,
          role: delegatedDuties[duty].base,
          active: true,
        });
        if (
          !holder ||
          holder.id === req.user.id ||
          (department && !(await Department.exists({ _id: department }))) ||
          (duty === "acting_hod" && String(holder.department) !== department)
        )
          fail(400, "Check staff role and department.");
        if (await Duty.exists({ ...activeDuty(holder, duty), department }))
          fail(409, "Duty already active.");
        const grant = await Duty.create({
          holder: holder._id,
          department,
          duty,
          start: new Date(),
          expiry: new Date(Date.now() + days * 86400000),
          issuer: req.user._id,
          reason,
        });
        return { id: grant.id };
      }),
    );
  },
);
university.post("/revoke", admin, body({ grant: id, reason }), async (req, res) =>
  ok(
    res,
    await mutate(async () => {
      const grant = await Duty.findOneAndUpdate(
        { _id: req.body.grant, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedBy: req.user._id, revocation: req.body.reason } },
      );
      if (!grant) fail(409, "Duty unavailable.");
      return { id: grant.id };
    }),
  ),
);
university.post(
  "/capacity",
  admin,
  body({ plan: id, section, capacity: z.number().int().min(1).max(5000) }),
  async (req, res) =>
    ok(
      res,
      await mutate(async () => {
        const plan = await FeePlan.findOne({ _id: req.body.plan, semester: 1 });
        if (!plan) fail(400, "Choose a first-semester fee plan.");
        const others = await FeePlan.distinct("_id", {
          program: plan.program,
          batch: plan.batch,
          semester: 1,
        });
        if (await Intake.exists({ plan: { $in: others }, section: req.body.section }))
          fail(409, "Section intake already configured.");
        return { id: (await Intake.create({ ...req.body, issuer: req.user._id })).id };
      }),
    ),
);
university.post(
  "/enrol",
  authorize("accountant"),
  body({ offer: id, intake: id, rollNumber: forms.enrollments.shape.rollNumber, evidence: reason }),
  async (req, res) => {
    const { offer, intake, rollNumber, evidence } = req.body;
    if (!(await Duty.exists(activeDuty(req.user, "finance_enrolment"))))
      fail(403, "Enrolment duty required.");
    const temporaryPassword = randomBytes(18).toString("base64url");
    const hash = await bcrypt.hash(temporaryPassword, 12);
    ok(
      res,
      await mutate(async () => {
        const admission = await Admission.findOne({ _id: offer, status: "Offered" });
        const program = admission && (await Program.findById(admission.program));
        if (
          !program ||
          !(await Duty.exists({
            ...activeDuty(req.user, "finance_enrolment"),
            department: program.department,
          }))
        )
          fail(403, "Offer unavailable for this department.");
        if (admission.conversion?.student)
          return {
            replayed: true,
            id: admission.id,
            erpNumber: admission.conversion.erpNumber,
            student: admission.conversion.student,
            invoice: admission.conversion.invoice,
          };
        if (String(admission.reviewer) === req.user.id) fail(403, "Independent review required.");
        const entry = await Intake.findById(intake);
        const plan =
          entry && (await FeePlan.findOne({ _id: entry.plan, program: program._id, semester: 1 }));
        if (!plan) fail(400, "Select an intake for the offered program.");
        const cohort = {
          program: program._id,
          department: program.department,
          batch: plan.batch,
          semester: 1,
          section: entry.section,
        };
        if ((await Enrollment.countDocuments(cohort)) + (await reserved(cohort)) >= entry.capacity)
          fail(409, "Section full.");
        if (
          (await User.exists({ email: admission.email })) ||
          (await Enrollment.exists({ rollNumber }))
        )
          fail(409, "Existing email or roll number. Refer to the registrar.");
        const billing = await preview(plan.id, entry.section);
        const student = await savePerson(
          {
            name: admission.name,
            email: admission.email,
            role: "student",
            department: program.department,
            phone: "",
            guardian: "",
          },
          null,
          hash,
        );
        const enrollment = await Enrollment.create({ ...cohort, student: student._id, rollNumber });
        const start = today();
        await StudentIdentity.create({
          student: student._id,
          enrollment: enrollment._id,
          start,
          end: new Date(Date.parse(start) + 364 * 86400000).toISOString().slice(0, 10),
          updatedBy: req.user._id,
        });
        const invoices = await Invoice.insertMany(
          billing.parts.map((p, i) => ({
            ...p,
            student: student._id,
            departmentName: billing.departmentName,
            plan: plan._id,
            instalment: i + 1,
            lateFee: billing.lateFee,
          })),
        );
        const result = {
          student: student.id,
          erpNumber: enrollment.erpNumber,
          invoice: invoices[0].id,
        };
        admission.conversion = { ...result, operator: req.user._id, evidence, at: new Date() };
        await admission.save();
        return { id: admission.id, ...result, temporaryPassword };
      }),
    );
  },
);

// Leadership can inspect intervention evidence without opening individual student files.
const leadership = authorize("faculty", "admin");
async function oversight(actor) {
  const now = new Date();
  const duty = Object.keys(delegatedDuties).filter(
    (k) => delegatedDuties[k].base === actor.role && delegatedDuties[k].mandate,
  );
  return Duty.find({
    holder: actor._id,
    duty: { $in: duty },
    start: { $lte: now },
    expiry: { $gt: now },
    revokedAt: null,
  })
    .populate("department", "name")
    .lean();
}
university.get("/mandates", leadership, async (req, res) => {
  const grants = await oversight(req.user);
  ok(
    res,
    grants.map((g) => ({
      id: g._id,
      name: g.duty.replaceAll("_", " "),
      scope: g.department?.name || "Institution",
      mandate: delegatedDuties[g.duty].mandate,
      expiry: g.expiry,
    })),
  );
});
university.post("/oversight", leadership, body({ grant: id }), async (req, res) => {
  const grant = (await oversight(req.user)).find((g) => String(g._id) === req.body.grant);
  if (!grant) fail(403, "Inactive mandate.");
  const policy = delegatedDuties[grant.duty];
  if (!policy.institution && !grant.department) fail(403, "Department unavailable.");
  const where = {
    reason: { $exists: true },
    ...(policy.institution ? {} : { department: grant.department._id }),
  };
  const total = await RegisterChange.countDocuments(where);
  const entries =
    policy.action === "reviewAttendance"
      ? await RegisterChange.find(where)
          .sort({ _id: -1 })
          .limit(50)
          .select("editor register revision createdAt")
          .populate("editor", "name")
          .populate({
            path: "register",
            select: "course date period",
            populate: { path: "course", select: "code section" },
          })
          .lean()
      : [];
  const scope = policy.institution ? {} : { department: grant.department._id };
  const [students, programmes, classes, faculty, registrations, exams] = await Promise.all([
    Enrollment.countDocuments(scope),
    Program.countDocuments(scope),
    Course.countDocuments(scope),
    Course.distinct("faculty", scope),
    Registration.aggregate([
      {
        $match: policy.institution
          ? {}
          : { "snapshot.program": { $in: await Program.distinct("_id", scope) } },
      },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Exam.aggregate([
      {
        $match: policy.institution ? {} : { course: { $in: await Course.distinct("_id", scope) } },
      },
      { $group: { _id: "$phase", count: { $sum: 1 } } },
    ]),
  ]);
  const metrics = [
    ["Current enrolments", students],
    ["Programmes", programmes],
    ["Course offerings", classes],
    ["Assigned instructors", faculty.length],
    ["Attendance overrides", total],
    ...registrations.map((r) => ["Registrations · " + r._id, r.count]),
    ...exams.map((r) => ["Regular exams · " + r._id, r.count]),
  ];
  ok(res, { total, entries, metrics, asOf: new Date() });
});

university.post(
  "/transfer",
  authorize("hod"),
  checkPermission("enrollments", "transfer"),
  body({
    enrollment: id,
    section,
    effective: z.iso.date(),
    programCode: section.optional(),
    reason,
    confirm: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  async (req, res) =>
    ok(res, await (req.body.programCode ? propose : transfer)(req.user, req.body)),
);
university.post(
  "/cancel-transfer",
  authorize("hod"),
  checkPermission("enrollments", "transfer"),
  body({ move: id, reason }),
  async (req, res) => ok(res, await cancelTransfer(req.user, req.body)),
);

university.get("/placements", authorize("admin"), async (req, res) => {
  const params = z
    .strictObject({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      size: z.coerce.number().int().min(1).max(50).default(10),
      sort: z.literal("effective").optional(),
      order: z.enum(["asc", "desc"]).default("asc"),
      q: z.string().trim().max(20).default(""),
    })
    .safeParse(req.query);
  if (!params.success) fail(400, "Invalid filters.");
  ok(res, await queue(req.user, params.data));
});
university.post(
  "/placements",
  authorize("admin"),
  body({ move: id, reason, approve: z.boolean() }),
  async (req, res) => ok(res, await decide(req.user, req.body)),
);
