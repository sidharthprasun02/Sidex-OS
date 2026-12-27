import { createHash } from "node:crypto";
import { Course, Enrollment } from "../models/Academic.js";
import { Intake } from "../models/Duty.js";
import { Assignment, FeePlan } from "../models/Operations.js";
import { Attendance, Mark, Exam, Slot, RegisterClock } from "../models/Teaching.js";
import { mutate, target } from "./registrar.js";
import { today } from "./operations.js";
import { fail } from "../utils/http.js";

export async function transfer(actor, input) {
  const { enrollment, section, effective, reason, confirm } = input;
  async function check() {
    if (effective !== today()) fail(400, "Only transfers effective today in India are supported.");
    const row = await target("enrollments", enrollment, actor);
    if (section === row.section || row.sectionSince >= effective)
      fail(409, "Choose a different section. Only one move per day is allowed.");
    const { department, program, batch, semester, student } = row;
    const cohort = { department, program, batch, semester };
    const plans = await FeePlan.distinct("_id", { program, batch, semester });
    const intake = await Intake.findOne({ plan: { $in: plans }, section });
    if (!intake) fail(409, "Destination intake capacity must be configured first.");
    const used = await Enrollment.countDocuments({ ...cohort, section });
    const courses = await Course.find({ ...cohort, section: { $in: [section, row.section] } })
      .sort({ code: 1, _id: 1 })
      .lean();
    const source = courses.filter((c) => c.section === row.section),
      dest = courses.filter((c) => c.section === section);
    const mapping = source.map((c) => ({
      code: c.code,
      source: c._id,
      destination: dest.find((d) => d.code === c.code && d.credits === c.credits)?._id,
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
      (await RegisterClock.exists({ ...all, date: effective })) ||
      (await Attendance.exists({ ...all, date: effective }))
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
  if (!confirm) {
    const { result, digest } = await check();
    return { ...result, digest };
  }
  return mutate(async () => {
    const { row, result, digest } = await check();
    if (confirm !== digest || result.blockers.length)
      fail(409, "Transfer conditions changed or blocked. Preview again.");
    const history = {
      from: row.section,
      to: section,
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
  });
}
