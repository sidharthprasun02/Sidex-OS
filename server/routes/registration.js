import { Router } from "express";
import { z } from "zod";
import { AcademicTerm, Enrollment, Course } from "../models/Academic.js";
import { Registration } from "../models/Registry.js";
import { Invoice } from "../models/Operations.js";
import { SectionMove } from "../models/SectionMove.js";
import { mutate, scope } from "../services/registrar.js";
import { today } from "../services/operations.js";
import { checkPermission, authorize } from "../middleware/auth.js";
import { id } from "../config/academicValidation.js";
import { ok, fail, validate } from "../utils/http.js";
export const registration = Router();
const path = "/registration";
async function eligibility(student) {
  const user = { role: "student", _id: student };
  const enrollment = await Enrollment.findOne({ student }).lean();
  const blockers = [];
  if (!enrollment) return { blockers: ["No current enrollment."], courses: [] };
  const term = await AcademicTerm.findOne({
    ...(enrollment.term ? { _id: enrollment.term } : {}),
    start: { $lte: today() },
    end: { $gte: today() },
  }).lean();
  if (!term) blockers.push("Ask the office to confirm the current academic session.");
  if (await SectionMove.exists({ student, status: { $in: ["Review", "Scheduled"] } }))
    blockers.push("Resolve your pending transfer.");
  if (
    await Invoice.exists({
      student,
      due: { $lte: today() },
      $expr: { $gt: ["$amount", { $add: ["$paid", { $ifNull: ["$aid", 0] }] }] },
    })
  )
    blockers.push("Clear invoices due today or earlier.");
  const courses = await Course.find(await scope(user, "courses"))
    .sort({ code: 1 })
    .select("code name credits")
    .lean();
  if (!courses.length) blockers.push("No courses assigned to this section.");
  const { program, semester, section, batch, rollNumber, erpNumber } = enrollment;
  return {
    blockers,
    courses,
    term: term?._id,
    session: term?.name,
    semester,
    program,
    section,
    batch,
    rollNumber,
    erpNumber,
  };
}
const access = checkPermission("registry", "documents");
registration.get(path, access, async (req, res) => {
  const p = z
    .strictObject({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      size: z.coerce.number().int().min(1).max(50).default(10),
      sort: z.enum(["updatedAt", "status"]).default("updatedAt"),
      order: z.enum(["asc", "desc"]).default("desc"),
      filter: z.enum(["Submitted", "Correction", "Approved", "Rejected"]).optional(),
      q: z.string().trim().max(80).default(""),
    })
    .safeParse(req.query);
  if (!p.success) fail(400, "Check registration filters.");
  const { page, size, sort, order, q, filter } = p.data;
  const student = req.user.role === "student";
  const where = {
    ...(student ? { student: req.user._id } : {}),
    ...(filter ? { status: filter } : {}),
  };
  if (q)
    where.$or = ["snapshot.rollNumber", "snapshot.erpNumber", "snapshot.session"].map((k) => ({
      [k]: { $regex: q.replace(/[^\w -]/g, "_"), $options: "i" },
    }));
  const items = await Registration.find(where)
    .sort({ [sort]: order === "asc" ? 1 : -1, _id: 1 })
    .limit(size)
    .skip((page - 1) * size)
    .populate("student", "name")
    .lean();
  ok(res, {
    items,
    total: await Registration.countDocuments(where),
    page,
    size,
    eligibility: student ? await eligibility(req.user._id) : undefined,
  });
});
const note = z.string().trim().min(5).max(300);
registration.post(
  path,
  access,
  authorize("student"),
  validate(
    z.strictObject({
      term: id,
      courses: z.array(id).min(1).max(100),
      address: z.string().trim().min(8).max(300),
      version: z.number().int().nonnegative().nullable(),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        const student = req.user._id,
          { term, courses, address, version } = req.body;
        const snapshot = await eligibility(student);
        if (
          snapshot.blockers.length ||
          String(snapshot.term) !== term ||
          courses.length !== snapshot.courses.length ||
          !snapshot.courses.every((c) => courses.includes(String(c._id)))
        )
          fail(409, "Eligibility or subject list changed. Review the current session.");
        const key = { student, term, semester: snapshot.semester };
        const prior = await Registration.findOne(key);
        if ((prior?.__v ?? null) !== version || (prior && prior.status !== "Correction"))
          fail(409, "Registration already submitted or changed.");
        const row = prior || new Registration(key);
        row.set({ snapshot, address, status: "Submitted" });
        row.history.push({ status: row.status, by: student, at: new Date(), address, snapshot });
        if (prior) row.increment();
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
registration.post(
  path + "/decision",
  checkPermission("registry", "review"),
  validate(
    z.strictObject({
      registration: id,
      version: z.number().int().nonnegative(),
      status: z.enum(["Correction", "Approved", "Rejected"]),
      reason: note,
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        const { registration, version, status, reason } = req.body;
        const row = await Registration.findOne({
          _id: registration,
          __v: version,
          status: "Submitted",
        });
        if (!row) fail(409, "Record changed. Refresh the list.");
        if (status === "Approved") {
          const current = await eligibility(row.student);
          if (current.blockers.length || JSON.stringify(current) !== JSON.stringify(row.snapshot))
            fail(409, "Academic details or fee eligibility changed. Return for correction.");
        }
        row.status = status;
        row.history.push({ status, reason, by: req.user._id, at: new Date() });
        row.increment();
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
