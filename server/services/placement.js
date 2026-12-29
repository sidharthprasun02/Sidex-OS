import { equivalent } from "./electiveSeats.js";
import { Lecture } from "../models/Lecture.js";
import { Course, Enrollment, Program } from "../models/Academic.js";
import { SectionMove, reserved } from "../models/SectionMove.js";
import { User } from "../models/User.js";
import { Duty, activeDuty, Intake } from "../models/Duty.js";
import { Assignment, FeePlan, Invoice } from "../models/Operations.js";
import { Attendance, RegisterClock, Mark, Exam, Slot } from "../models/Teaching.js";
import { today } from "./operations.js";
import { target, mutate } from "./registrar.js";
import { fail } from "../utils/http.js";
import { createHash } from "node:crypto";

async function registrar(actor) {
  if (actor.role !== "admin" || !(await Duty.exists(activeDuty(actor, "registrar"))))
    fail(403, "Active registrar mandate required.");
}
async function inspect(actor, { enrollment, section, programCode, reason, effective }) {
  if (effective !== today())
    fail(409, "Cross-department approvals must be completed today in IST.");
  const row = await target("enrollments", enrollment, actor);
  const program = await Program.findOne({ code: programCode });
  if (!program || program.department.equals(row.department) || program.semesters < row.semester)
    fail(400, "Choose a valid programme in a different department.");
  const { batch, semester, student } = row;
  const dest = { program: program._id, department: program.department, batch, semester, section };
  const source = {
    program: row.program,
    department: row.department,
    batch,
    semester,
    section: row.section,
  };
  const plans = await FeePlan.distinct("_id", { program: dest.program, batch, semester });
  const intake = await Intake.findOne({ plan: { $in: plans }, section });
  if (!intake) fail(409, "Configure destination intake first.");
  const used = (await Enrollment.countDocuments(dest)) + (await reserved(dest));
  const link = await equivalent(row, source, dest);
  const courses = await Course.find({ ...source, elective: null })
    .sort({ code: 1 })
    .lean();
  const next = await Course.find({ ...dest, elective: null }).lean();
  if (link) {
    courses.push(link.from);
    next.push(link.to);
  }
  const mapping = courses.map((c) => ({
    code: c.code,
    source: c._id,
    ...(c.elective
      ? {
          elective: true,
          credits: c.credits,
          available: link.available,
          from: c.elective,
          to: link.to.elective,
        }
      : {}),
    destination: next.find(
      (n) =>
        n.code === c.code && n.credits === c.credits && Boolean(n.elective) === Boolean(c.elective),
    )?._id,
  }));
  const all = { course: { $in: [...courses, ...next].map((c) => c._id) } };
  const impact = {
    classes: await Slot.countDocuments({ course: { $in: next.map((c) => c._id) } }),
    assignments: await Assignment.countDocuments(all),
    exams: await Exam.countDocuments(all),
    marks: await Mark.countDocuments({ student }),
    attendance: await Attendance.countDocuments({ student }),
    invoices: await Invoice.countDocuments({ student }),
  };
  const blockers = [];

  const promotion = row.transitions?.at(-1);
  const advanced =
    semester > 1 &&
    promotion?.to === semester &&
    promotion.from === semester - 1 &&
    row.term &&
    String(promotion.term) === String(row.term);
  if (
    !advanced &&
    ((row.term && !link) ||
      row.sectionSince ||
      row.transitions?.length ||
      semester !== 1 ||
      (await Enrollment.exists({ _id: row._id, "sectionHistory.0": { $exists: true } })))
  )
    blockers.push(
      "Only initial first-semester placements or verified semester promotions are supported.",
    );
  if (
    advanced &&
    (row.sectionSince >= effective ||
      (await Enrollment.exists({ _id: row._id, "sectionHistory.semester": semester })))
  )
    blockers.push("A change has already occurred in this semester.");
  const prior = await Course.distinct("_id", {
    program: row.program,
    batch,
    semester: { $lt: semester },
  });
  const outside = { student, course: { $nin: prior } };
  if (
    advanced &&
    ((await Mark.exists({
      student,
      course: { $in: prior },
      $or: [{ withheld: true }, { internal: null }, { external: null }],
    })) ||
      (await Mark.exists(outside)) ||
      (await Attendance.exists(outside)))
  )
    blockers.push("Only completed prior-semester records can be preserved.");
  if (used >= intake.capacity) blockers.push("Destination is full.");
  if (!courses.length || courses.length !== next.length || mapping.some((m) => !m.destination))
    blockers.push("Course codes and credits must match.");
  if (
    impact.exams ||
    impact.assignments ||
    (!advanced && (impact.marks || impact.attendance)) ||
    (await Lecture.exists({ ...all, completedAt: { $ne: null } })) ||
    (await RegisterClock.exists(all)) ||
    (await Attendance.exists(all))
  )
    blockers.push(
      "Teaching or assessment records exist. A separate academic migration is required.",
    );
  if (await SectionMove.exists({ enrollment, status: "Scheduled" }))
    blockers.push("Cancel the scheduled transfer first.");
  const result = {
    from: row.section,
    to: program.code + " · " + section,
    used,
    capacity: intake.capacity,
    mapping,
    impact,
    blockers,
  };
  const digest = createHash("sha256")
    .update(
      JSON.stringify([row.id, row.updatedAt, student, source, dest, reason, effective, result]),
    )
    .digest("hex");
  return { result, digest, row, dest, link };
}
export function propose(actor, input) {
  async function run() {
    const { row, dest, result, digest } = await inspect(actor, input);
    if (!input.confirm) return { ...result, digest, exception: true };
    if (
      result.blockers.length ||
      input.confirm !== digest ||
      (await SectionMove.exists({ enrollment: row._id, status: "Review" }))
    )
      fail(409, "Proposal blocked, changed or already submitted.");
    const move = await SectionMove.create({
      student: row.student,
      author: actor._id,
      enrollment: row._id,
      department: row.department,
      program: row.program,
      batch: row.batch,
      semester: row.semester,
      from: row.section,
      section: dest.section,
      programCode: input.programCode,
      effective: input.effective,
      reason: input.reason,
      mapping: JSON.stringify(result.mapping),
      digest,
      status: "Review",
      invoiceCount: result.impact.invoices,
    });
    return { id: move.id, review: true };
  }
  return input.confirm ? mutate(run) : run();
}
export async function queue(actor, { page, size, q, order }) {
  await registrar(actor);
  const where = { status: "Review" };
  if (q) where.programCode = { $regex: q.replace(/[^a-zA-Z0-9_-]/g, "_"), $options: "i" };
  const sort = order === "asc" ? 1 : -1;
  const items = await SectionMove.find(where)
    .select("student author program programCode from section reason effective invoiceCount mapping")
    .populate("student author", "name")
    .populate("program", "code")
    .sort({ effective: sort, _id: sort })
    .skip((page - 1) * size)
    .limit(size)
    .lean();
  return { items, page, size, total: await SectionMove.countDocuments(where) };
}
export function decide(actor, { move, reason, approve }) {
  return mutate(async () => {
    await registrar(actor);
    const m = await SectionMove.findOne({ _id: move, status: "Review" });
    if (!m) fail(409, "Review no longer available.");
    if (m.author.equals(actor._id)) fail(403, "Independent review required.");
    if (approve) {
      const hod = await User.findOne({
        _id: m.author,
        role: "hod",
        active: true,
        department: m.department,
      });
      if (!hod) fail(409, "Source authority changed.");
      const { row, result, dest, digest, link } = await inspect(hod, m);
      if (digest !== m.digest || result.blockers.length)
        fail(409, "Transfer changed or blocked. Reject and request a fresh preview.");
      const changed = await User.updateOne(
        { _id: m.student, department: m.department, active: true, role: "student" },
        { $set: { department: dest.department } },
      );
      if (!changed.modifiedCount) fail(409, "Student changed.");
      if (link) {
        const { registration, from, to } = link;
        registration.allocatedElective = to.elective;
        registration.history.push({
          status: "Transferred",
          at: new Date(),
          by: actor._id,
          move: m._id,
          from: from.elective,
          to: to.elective,
          reason,
        });
        await registration.save();
      }
      const interval = {
        from: row.section,
        to: dest.section,
        program: row.program,
        electiveSince: row.electiveSince,
        start: row.sectionSince || "0001-01-01",
        end: m.effective,
        semester: row.semester,
        actor: actor._id,
        reason: m.reason,
        mapping: result.mapping.map(({ source, destination }) => ({ source, destination })),
      };
      const saved = await Enrollment.updateOne(
        { _id: row._id, updatedAt: row.updatedAt },
        {
          $set: {
            ...dest,
            ...(link ? { elective: link.to.elective, electiveSince: m.effective } : {}),
            sectionSince: m.effective,
          },
          $push: { sectionHistory: interval },
        },
        { runValidators: true },
      );
      if (!saved.modifiedCount) fail(409, "Enrollment changed.");
    }
    m.set({ decision: reason, reviewer: actor._id, status: approve ? "Applied" : "Rejected" });
    await m.save();
    return { id: m.id, status: m.status };
  });
}
