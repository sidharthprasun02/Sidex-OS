import { together } from "../utils/coalesce.js";
import { publishDue, dueReleases } from "./planner.js";
import { SectionMove, reserved } from "../models/SectionMove.js";
import { current, state } from "../config/tenant.js";
import { User } from "../models/User.js";
import { Audit } from "../models/Operations.js";
import { createHash } from "node:crypto";
import { Course, Enrollment } from "../models/Academic.js";
import { Intake } from "../models/Duty.js";
import { Assignment, FeePlan } from "../models/Operations.js";
import { Attendance, Mark, Exam, Slot, RegisterClock } from "../models/Teaching.js";
import { mutate, target } from "./registrar.js";
import { today } from "./operations.js";
import { fail } from "../utils/http.js";

async function processMove(actor, input, scheduled) {
  const { enrollment, section, effective, reason, confirm } = input;
  async function check() {
    if (!scheduled && effective < today()) fail(400, "Retroactive moves require registrar review.");
    if (
      !scheduled &&
      (await SectionMove.exists({
        enrollment,
        status: { $in: ["Scheduled", "Review"] },
        department: actor.department,
      }))
    )
      fail(409, "Resolve the pending transfer first.");
    const row = await target("enrollments", enrollment, actor);
    if (section === row.section || row.sectionSince >= effective)
      fail(409, "Choose a different section. Only one move per day is allowed.");
    const { department, program, batch, semester, student } = row;
    const cohort = { department, program, batch, semester };
    const plans = await FeePlan.distinct("_id", { program, batch, semester });
    const intake = await Intake.findOne({ plan: { $in: plans }, section });
    if (!intake) fail(409, "Destination intake capacity must be configured first.");
    const used =
      (await Enrollment.countDocuments({ ...cohort, section })) +
      (await reserved({ ...cohort, section }, scheduled?._id));
    const courses = await Course.find({
      ...cohort,
      elective: { $in: [null, ...(row.elective ? [row.elective] : [])] },
      section: { $in: [section, row.section] },
    })
      .sort({ code: 1, _id: 1 })
      .lean();
    const source = courses.filter((c) => c.section === row.section),
      dest = courses.filter((c) => c.section === section);
    const mapping = source.map((c) => ({
      code: c.code,
      source: c._id,
      destination: dest.find(
        (d) =>
          d.code === c.code && d.credits === c.credits && String(d.elective) === String(c.elective),
      )?._id,
    }));
    const all = { course: { $in: courses.map((c) => c._id) } };
    const impact = {
      classes: await Slot.countDocuments({ course: { $in: dest.map((c) => c._id) } }),
      assignments: await Assignment.countDocuments(all),
      attendance: await Attendance.countDocuments({ ...all, student }),
      marks: await Mark.countDocuments({ ...all, student }),
      exams: await Exam.countDocuments(all),
    };
    const blockers = [];
    if (used >= intake.capacity) blockers.push("Destination is full.");
    if (!source.length || source.length !== dest.length || mapping.some((m) => !m.destination))
      blockers.push("Course codes and credits must match in both sections.");
    if (impact.marks || impact.exams || impact.assignments)
      blockers.push("Existing assessments or assignments require registrar review.");
    if (
      (await RegisterClock.exists({ ...all, date: { $gte: effective } })) ||
      (await Attendance.exists({ ...all, date: { $gte: effective } }))
    )
      blockers.push(
        "A register has already started today. Transfer before classes on another day.",
      );
    const result = {
      from: row.section,
      to: section,
      used,
      capacity: intake.capacity,
      mapping,
      impact,
      blockers,
    };
    const digest = createHash("sha256")
      .update(JSON.stringify([row.id, row.updatedAt, student, effective, reason, result]))
      .digest("hex");
    return { row, result, digest };
  }
  if (!scheduled && !confirm) {
    const { result, digest } = await check();
    return { ...result, digest };
  }
  const { row, result, digest } = await check();
  const mapping = JSON.stringify(result.mapping);
  if (
    scheduled &&
    (scheduled.mapping !== mapping ||
      scheduled.from !== row.section ||
      String(scheduled.student) !== String(row.student) ||
      scheduled.batch !== row.batch ||
      scheduled.semester !== row.semester ||
      !scheduled.program.equals(row.program))
  )
    fail(409, "Course mapping or enrolment changed.");
  if ((!scheduled && confirm !== digest) || result.blockers.length)
    fail(409, "Transfer conditions changed or blocked. Preview again.");
  if (!scheduled) {
    const future = effective > today();
    const { student, program, department, batch, semester } = row;
    const move = await SectionMove.create({
      student,
      program,
      department,
      batch,
      semester,
      enrollment,
      status: future ? "Scheduled" : "Applied",
      from: row.section,
      section,
      effective,
      reason,
      author: actor._id,
      mapping,
    });
    if (future) return { id: move.id, scheduled: true, effective };
  }
  const history = {
    from: row.section,
    to: section,
    electiveSince: row.electiveSince,
    start: row.sectionSince || "0001-01-01",
    end: effective,
    semester: row.semester,
    actor: actor._id,
    reason,
    mapping: result.mapping.map(({ source, destination }) => ({ source, destination })),
  };
  const saved = await Enrollment.updateOne(
    { _id: row._id, section: row.section, updatedAt: row.updatedAt },
    { $set: { section, sectionSince: effective }, $push: { sectionHistory: history } },
    { runValidators: true },
  );
  if (saved.modifiedCount !== 1) fail(409, "Enrollment changed. Preview again.");
  return { id: row.id, section };
}

export const transfer = (actor, input) =>
  input.confirm ? mutate(() => processMove(actor, input)) : processMove(actor, input);
export async function cancelTransfer(actor, { move, reason }) {
  return mutate(async () => {
    const row = await SectionMove.findOneAndUpdate(
      { _id: move, department: actor.department, status: "Scheduled" },
      { $set: { status: "Cancelled", decision: reason, reviewer: actor._id } },
    );
    if (!row) fail(409, "Schedule unavailable. Reload enrollment.");
    return { id: row.id };
  });
}
// Process outstanding dates on authenticated activity. No dependency on an always-on worker.
export async function applyDue(day = today()) {
  const due = { status: "Scheduled", effective: { $lte: day } };
  const ids = SectionMove.find(due).sort({ effective: 1, _id: 1 }).select("_id").lean().cursor();
  for await (const { _id } of ids)
    await mutate(async () => {
      const move = await SectionMove.findOne({ ...due, _id });
      if (!move) return;
      const actor = await User.findOne({
        _id: move.author,
        active: true,
        role: "hod",
        department: move.department,
      });
      try {
        if (!actor) fail(409, "Department authority changed.");
        await processMove(
          actor,
          {
            enrollment: move.enrollment,
            section: move.section,
            effective: move.effective,
            reason: move.reason,
          },
          move,
        );
        move.status = "Applied";
      } catch (e) {
        if (![404, 409].includes(e.httpStatus)) throw e;
        move.status = "Blocked";
        move.decision = e.message;
      }
      await move.save();
      await Audit.create({
        actor: move.author,
        name: actor?.name || "Former HOD",
        resource: "university",
        action: "transfer" + move.status,
        target: move.id,
        count: 1,
      });
    });
}
const drain = together(async () => {
  // Overlap discovery only. Release mutations still follow section moves
  // and recheck the schedule and authority inside each transaction.
  const day = today();
  const [, pending] = await Promise.all([applyDue(day), dueReleases(day)]);
  await publishDue(day, pending);
});
export async function activateTransfers(req, res, next) {
  const tenant = current()?.tenant;
  if (!tenant || !["read-only", "suspended"].includes(state(tenant))) {
    await drain();
  }
  next();
}
