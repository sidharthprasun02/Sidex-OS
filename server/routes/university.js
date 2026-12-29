import { propose, decide, queue } from "../services/placement.js";
import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { Withdrawal, ApexDecision, Duty, Intake, activeDuty } from "../models/Duty.js";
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
const apexRoles = ["vice_chancellor", "chancellor"];
const currentDecision = () => ApexDecision.findOne().sort({ _id: -1 }).lean();
async function apexOptions() {
  const now = new Date();
  const rows = await Duty.find({
    duty: { $in: apexRoles },
    start: { $lte: now },
    expiry: { $gt: now },
    revokedAt: null,
  })
    .populate({ path: "holder", match: { role: "admin", active: true }, select: "name" })
    .lean();
  return rows
    .filter((r) => r.holder)
    .map((r) => ({
      id: r._id,
      name: r.holder.name,
      role: r.duty,
      mandate: delegatedDuties[r.duty].mandate,
      expiry: r.expiry,
    }));
}
university.post(
  "/apex",
  admin,
  body({ grant: id.nullable(), revision: z.number().int().nonnegative(), reason }),
  async (req, res) => {
    const { grant, revision, reason } = req.body;
    ok(
      res,
      await mutate(async () => {
        const previous = await currentDecision();
        if ((previous?._id ?? 0) !== revision)
          fail(409, "Authority changed. Reopen duties before saving.");
        if ((previous?.grant?.toString() ?? null) === grant)
          fail(409, "Choose a different authority.");
        if (grant && !(await apexOptions()).some((r) => String(r.id) === grant))
          fail(409, "Select an active leadership mandate.");
        await ApexDecision.create({ _id: revision + 1, grant, issuer: req.user._id, reason });
        return { id: String(revision + 1) };
      }),
    );
  },
);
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
    const last = await currentDecision();
    const options = await apexOptions();
    data.apex = {
      revision: last?._id ?? 0,
      grant: options.find((o) => o.id.equals(last?.grant))?.id ?? null,
      options,
    };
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
      $or: [
        { offer: null, requiresAcceptance: { $ne: true } },
        { "offer.state": "Accepted", "offer.expires": { $gt: new Date() } },
      ],
    })
      .select("name program subject walkIn.intake offer.intake offer.expires offer.state")
      .sort({ _id: 1 })
      .limit(100);
    const plans = await FeePlan.distinct("_id", { program: { $in: programs }, semester: 1 });
    data.intakes = await Intake.find({ plan: { $in: plans } })
      .limit(200)
      .populate("plan", "title batch program")
      .lean();
    const codes = new Map(
      (
        await Program.find({ _id: { $in: programs } })
          .select("code")
          .lean()
      ).map((p) => [String(p._id), p.code]),
    );
    for (const entry of data.intakes) entry.programCode = codes.get(String(entry.plan?.program));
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
  "/walk-in",
  authorize("accountant"),
  body({
    intake: id,
    name: z.string().trim().min(2).max(100),
    email: z.email().max(254).toLowerCase(),
    evidence: reason,
    statement: z.string().trim().min(10).max(800),
  }),
  async (req, res) => {
    const { intake, name, email, evidence, statement } = req.body;
    const tracking = randomBytes(24).toString("base64url");
    const result = await mutate(async () => {
      const entry = await Intake.findById(intake);
      const plan = entry && (await FeePlan.findOne({ _id: entry.plan, semester: 1 }));
      const program = plan && (await Program.findById(plan.program));
      if (
        !program ||
        !(await Duty.exists({
          ...activeDuty(req.user, "finance_enrolment"),
          department: program.department,
        }))
      )
        fail(403, "Active enrolment duty required for this programme.");
      if (
        (await User.exists({ email })) ||
        (await Admission.exists({ email, status: { $ne: "Declined" } }))
      )
        fail(
          409,
          "Existing account or application. Refer the candidate to admissions for duplicate review.",
        );
      const cohort = {
        program: program._id,
        batch: plan.batch,
        semester: 1,
        section: entry.section,
      };
      if ((await Enrollment.countDocuments(cohort)) + (await reserved(cohort)) >= entry.capacity)
        fail(409, "Section full.");
      const row = await Admission.create({
        name,
        email,
        statement,
        program: program._id,
        subject: program.name,
        digest: createHash("sha256").update(tracking).digest("hex"),
        walkIn: {
          operator: req.user._id,
          intake,
          section: entry.section,
          batch: plan.batch,
          evidence,
        },
      });
      return { id: row.id };
    });
    ok(res, { ...result, tracking }, 201);
  },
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
        if (
          admission.walkIn?.intake &&
          (!admission.walkIn.intake.equals(intake) ||
            !admission.reviewer ||
            admission.walkIn.operator.equals(admission.reviewer))
        )
          fail(409, "Walk-in requires an independently reviewed offer for this intake.");
        if (admission.requiresAcceptance && !admission.offer)
          fail(409, "Issue a seat offer and obtain acceptance first.");
        if (
          admission.offer &&
          (admission.offer.state !== "Accepted" ||
            admission.offer.expires <= new Date() ||
            !admission.offer.intake.equals(intake))
        )
          fail(409, "An accepted, unexpired offer for this intake is required.");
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
        if (
          (await Enrollment.countDocuments(cohort)) +
            (await reserved(cohort, undefined, admission._id)) >=
          entry.capacity
        )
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
        if (admission.offer) {
          admission.offer.state = "Enrolled";
          admission.increment();
        }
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
  const last = await currentDecision();
  ok(
    res,
    grants.map((g) => ({
      id: g._id,
      apex: apexRoles.includes(g.duty) && g._id.equals(last?.grant),
      name: g.duty.replaceAll("_", " "),
      scope: g.department?.name || "Institution",
      mandate: delegatedDuties[g.duty].mandate,
      expiry: g.expiry,
    })),
  );
});

const liveAcademic = () => ({
  duty: { $in: ["acting_hod", "dean"] },
  revokedAt: null,
  start: { $lte: new Date() },
  expiry: { $gt: new Date() },
});
async function authority(actor, grant) {
  const active = (await oversight(actor)).find((g) => g._id.equals(grant));
  if (!active) fail(403, "Inactive mandate.");
  if (active.duty === "registrar") return "registrar";
  if (apexRoles.includes(active.duty) && active._id.equals((await currentDecision())?.grant))
    return "apex";
  fail(403, "An active registrar or designated final authority is required.");
}
university.post("/withdrawals", authorize("admin"), body({ mandate: id }), async (req, res) => {
  const registrar = (await authority(req.user, req.body.mandate)) === "registrar";
  const active = await Duty.find(liveAcademic())
    .select("duty holder department expiry")
    .populate("holder department", "name")
    .sort({ _id: -1 })
    .limit(100)
    .lean();
  const rows = await Withdrawal.find(
    registrar
      ? { author: req.user._id }
      : { status: "Pending", grant: { $in: active.map((d) => d._id) } },
  )
    .sort({ createdAt: -1 })
    .limit(100)
    .populate({
      path: "grant",
      select: "duty holder department expiry revokedAt",
      populate: { path: "holder department", select: "name" },
    })
    .lean();
  ok(res, {
    active: registrar ? active : [],
    rows: rows.map((r) => ({
      ...r,
      canReview: !registrar && !r.author.equals(req.user._id),
      inactive: !r.grant || !!r.grant.revokedAt || r.grant.expiry <= new Date(),
    })),
  });
});
university.post(
  "/withdraw",
  authorize("admin"),
  body({ mandate: id, grant: id, reason }),
  async (req, res) => {
    const { mandate, grant, reason } = req.body;
    ok(
      res,
      await mutate(async () => {
        if ((await authority(req.user, mandate)) !== "registrar") fail(403, "Registrar required.");
        if (!(await Duty.exists({ _id: grant, ...liveAcademic() })))
          fail(409, "Duty is no longer eligible.");
        if (await Withdrawal.exists({ grant, status: "Pending" }))
          fail(409, "Already awaiting review.");
        const request = await Withdrawal.create({ grant, mandate, author: req.user._id, reason });
        return { id: request.id };
      }),
    );
  },
);
university.post(
  "/resolve-withdrawal",
  authorize("admin"),
  body({ mandate: id, request: id, approve: z.boolean(), reason }),
  async (req, res) => {
    const { mandate, request, approve, reason } = req.body;
    ok(
      res,
      await mutate(async () => {
        if ((await authority(req.user, mandate)) !== "apex")
          fail(403, "Designated final authority required.");
        const row = await Withdrawal.findOne({ _id: request, status: "Pending" });
        if (!row) fail(409, "Request unavailable or already reviewed.");
        if (row.author.equals(req.user._id)) fail(403, "An independent reviewer is required.");
        const grant = await Duty.findOne({ _id: row.grant, ...liveAcademic() });
        if (!grant) fail(409, "This duty is no longer active.");
        if (approve) {
          if (
            !(await Duty.exists({
              _id: row.mandate,
              ...activeDuty({ _id: row.author }, "registrar"),
            })) ||
            !(await User.exists({ _id: row.author, active: true, role: "admin" }))
          )
            fail(409, "Registrar mandate ended. Reject and request a new review.");
          grant.revokedAt = new Date();
          grant.revokedBy = req.user._id;
          grant.revocation = reason;
          await grant.save();
        }
        row.status = approve ? "Approved" : "Rejected";
        row.reviewer = req.user._id;
        row.authority = mandate;
        row.decision = reason;
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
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
