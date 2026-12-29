import { User } from "../models/User.js";
import { Router } from "express";
import { z } from "zod";
import { Program, AcademicTerm, Enrollment, Course } from "../models/Academic.js";
import { Elective, Registration } from "../models/Registry.js";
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
  const courses = await Course.find({ $and: [await scope(user, "courses"), { elective: null }] })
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
const reserved = ["Submitted", "Approved"];
function cohort(snapshot) {
  return {
    program: snapshot.program,
    term: snapshot.term,
    semester: snapshot.semester,
    $or: [{ batch: null }, { batch: snapshot.batch, sections: snapshot.section }],
  };
}
async function options(snapshot) {
  if (!snapshot?.term) return [];
  const rows = await Elective.find(cohort(snapshot))
    .select("code name capacity")
    .sort({ code: 1 })
    .lean();
  const taken = await Registration.aggregate([
    {
      $match: {
        "snapshot.elective._id": { $in: rows.map((r) => r._id) },
        status: { $in: reserved },
      },
    },
    { $group: { _id: "$snapshot.elective._id", n: { $sum: 1 } } },
  ]);
  return rows.map((row) => ({
    ...row,
    available: row.capacity - (taken.find((t) => t._id.equals(row._id))?.n || 0),
  }));
}
registration.post(
  path + "/elective",
  checkPermission("registry", "review"),
  validate(
    z.strictObject({
      program: z.string().trim().toUpperCase().min(1).max(32),
      session: z.string().trim().min(1).max(120),
      semester: z.number().int().min(1).max(30),
      code: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9_-]{1,32}$/),
      name: z.string().trim().min(2).max(100),
      teaching: z
        .strictObject({
          batch: z.number().int().min(1900).max(2200),
          sections: z
            .array(
              z
                .string()
                .trim()
                .toUpperCase()
                .regex(/^[A-Z0-9][A-Z0-9_-]{0,19}$/),
            )
            .min(1)
            .max(20),
          faculty: z.email().toLowerCase(),
          credits: z.number().int().min(1).max(12),
        })
        .optional(),
      capacity: z.number().int().min(1).max(5000),
    }),
  ),
  async (req, res) => {
    const { program, session, teaching, ...fields } = req.body;
    ok(
      res,
      await mutate(async () => {
        const p = await Program.findOne({ code: program }),
          t = await AcademicTerm.findOne({ name: session, end: { $gte: today() } });
        if (!p || !t || fields.semester > p.semesters)
          fail(400, "Check program code, semester and session name.");
        const key = { term: t._id, program: p._id, semester: fields.semester };
        if ((await Elective.countDocuments(key)) >= 50)
          fail(409, "Maximum 50 options per semester.");
        const row = await Elective.create({
          ...key,
          ...fields,
          ...(teaching ? { batch: teaching.batch, sections: teaching.sections } : {}),
          issuer: req.user._id,
        });
        if (teaching) {
          const faculty = await User.findOne({
            role: "faculty",
            email: teaching.faculty,
            department: p.department,
            active: true,
          });
          if (
            !faculty ||
            !/^[A-Z0-9][A-Z0-9_-]{0,19}$/.test(fields.code) ||
            new Set(teaching.sections).size !== teaching.sections.length
          )
            fail(
              400,
              "Check department faculty, unique sections and course code (20 characters maximum).",
            );
          await Course.insertMany(
            teaching.sections.map((section) => ({
              section,
              batch: teaching.batch,
              semester: fields.semester,
              program: p._id,
              department: p.department,
              faculty: faculty._id,
              code: fields.code,
              name: fields.name,
              credits: teaching.credits,
              elective: row._id,
              electiveTerm: t._id,
            })),
          );
        }
        return { id: row.id };
      }),
      201,
    );
  },
);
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
  const target = student ? await eligibility(req.user._id) : null;
  ok(res, {
    electives: await options(target),
    items,
    total: await Registration.countDocuments(where),
    page,
    size,
    eligibility: target,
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
      elective: id.optional(),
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
        if (req.body.elective) {
          const selected = await Elective.findOne({ ...cohort(snapshot), _id: req.body.elective })
            .select("code name capacity")
            .lean();
          if (
            !selected ||
            (await Registration.countDocuments({
              "snapshot.elective._id": selected._id,
              status: { $in: reserved },
            })) >= selected.capacity
          )
            fail(409, "Elective unavailable. Refresh the options.");
          delete selected.capacity;
          snapshot.elective = selected;
        }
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
          if (row.snapshot.elective)
            current.elective = await Elective.findOne({
              ...cohort(current),
              _id: row.snapshot.elective._id,
            })
              .select("code name")
              .lean();
          if (current.blockers.length || JSON.stringify(current) !== JSON.stringify(row.snapshot))
            fail(409, "Academic details or fee eligibility changed. Return for correction.");
          if (
            current.elective &&
            (await Elective.exists({ _id: current.elective._id, batch: { $ne: null } }))
          ) {
            const linked = await Course.findOne({
              elective: current.elective._id,
              electiveTerm: row.term,
              section: current.section,
              batch: current.batch,
            });
            if (!linked) fail(409, "Teaching group missing.");
            const result = await Enrollment.updateOne(
              { student: row.student, term: row.term, semester: row.semester },
              { $set: { elective: current.elective._id, electiveSince: today() } },
            );
            if (result.matchedCount !== 1)
              fail(409, "Confirm the academic term on the enrollment first.");
          }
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
