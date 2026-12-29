import { Lesson } from "../models/Learning.js";
import { connection, seats } from "../config/tenant.js";
import { Assignment, Notice, Family, Subscription, FeePlan } from "../models/Operations.js";
import { logMutation } from "./audit.js";
import { Allocation } from "../models/Campus.js";
import { Application } from "../models/Careers.js";
import { User } from "../models/User.js";
import { SectionMove, reserved } from "../models/SectionMove.js";
import { Intake } from "../models/Duty.js";
import { Attendance, RegisterClock, Mark, Slot, Exam } from "../models/Teaching.js";
import {
  Department,
  Program,
  Course,
  Enrollment,
  profileModel,
  resources,
} from "../models/Academic.js";
import { managedRoles } from "../config/permissions.js";
import { rowScope } from "../middleware/auth.js";
import { fail } from "../utils/http.js";

export async function scope(actor, key) {
  if (key === "users") {
    const condition = { role: { $in: managedRoles[actor.role] || [] } };
    if (actor.role === "hod") Object.assign(condition, rowScope(actor, key));
    return condition;
  }
  if (actor.role === "hod" && key === "departments")
    return { _id: rowScope(actor, key).department };
  if (actor.role === "student" && key === "courses") {
    const enrollment = await Enrollment.findOne({ student: actor._id });
    return studentScope(enrollment);
  }
  return rowScope(actor, key);
}
export function populate(query, key) {
  if (key !== "departments") query.populate("department", "name code");
  if (["courses", "enrollments"].includes(key)) query.populate("program", "name code semesters");
  if (key === "courses") query.populate("faculty", "name");
  if (key === "enrollments") query.populate("student", "name email").populate("term", "name");
  return query;
}
export async function withProfiles(rows) {
  const output = new Map();
  for (const Model of new Set(rows.map((r) => profileModel(r.role)))) {
    const ids = rows.filter((r) => profileModel(r.role) === Model).map((r) => r._id);
    for (const p of await Model.find({ user: { $in: ids } }).lean()) output.set(String(p.user), p);
  }
  return rows.map((r) => ({ ...r, profile: output.get(String(r._id)) || {} }));
}
const conflict = () => fail(409, "This record is in use. Reassign its linked records first.");
export async function checkSeats({ program, batch, semester, section }, count = 1) {
  const cohort = { program, batch, semester, section };
  const plans = await FeePlan.distinct("_id", { program, batch, semester });
  const intake = await Intake.findOne({ plan: { $in: plans }, section });
  if (
    intake &&
    (await Enrollment.countDocuments(cohort)) + (await reserved(cohort)) + count > intake.capacity
  )
    fail(409, "Section capacity includes scheduled transfers and active admission holds.");
}
export async function unused(key, id) {
  if (
    key === "enrollments" &&
    (await SectionMove.exists({ enrollment: id, status: { $in: ["Scheduled", "Review"] } }))
  )
    fail(409, "Cancel the scheduled move first.");
  if (
    key === "enrollments" &&
    (await Enrollment.exists({
      _id: id,
      $or: [{ "transitions.0": { $exists: true } }, { sectionSince: { $exists: true } }],
    }))
  )
    fail(409, "This enrollment has academic history.");
  if (
    key === "courses" &&
    ((await Course.exists({ _id: id, elective: { $ne: null } })) ||
      (await Lesson.exists({ course: id })) ||
      (await Assignment.exists({ course: id })) ||
      (await Notice.exists({ course: id })))
  )
    conflict();
  if (key === "departments" && (await Notice.exists({ department: id }))) conflict();
  if (
    key === "courses" &&
    ((await Exam.exists({ course: id })) ||
      (await Slot.exists({ course: id })) ||
      (await Attendance.exists({ course: id })) ||
      (await Mark.exists({ course: id })))
  )
    conflict();
  if (
    key === "departments" &&
    ((await Program.exists({ department: id })) || (await User.exists({ department: id })))
  )
    conflict();
  if (
    key === "programs" &&
    ((await FeePlan.exists({ program: id })) ||
      (await Course.exists({ program: id })) ||
      (await Enrollment.exists({ program: id })))
  )
    conflict();
  if (
    key === "users" &&
    ((await Course.exists({ faculty: id })) ||
      (await Allocation.exists({ student: id })) ||
      (await Application.exists({ student: id })) ||
      (await Enrollment.exists({ student: id })) ||
      (await Exam.exists({ "candidates.student": id })))
  )
    conflict();
}
export async function prepare(key, input, actor, current) {
  const data = { ...input };
  if (key === "users") {
    if (!managedRoles[actor.role]?.includes(data.role) || (current && current.role !== data.role))
      fail(403, "This role cannot be assigned.");
    if (actor.role === "hod" && String(actor.department) !== data.department)
      fail(403, "Outside your department.");
    if (current && String(current.department ?? "") !== String(data.department ?? ""))
      await unused(key, current._id);
  }
  if (data.department && !(await Department.exists({ _id: data.department })))
    fail(400, "Choose an existing department.");
  if (key === "programs" && current) {
    if (String(current.department) !== data.department) await unused(key, current._id);
    if (
      (await FeePlan.exists({ program: current._id, semester: { $gt: data.semesters } })) ||
      (await Course.exists({ program: current._id, semester: { $gt: data.semesters } })) ||
      (await Enrollment.exists({ program: current._id, semester: { $gt: data.semesters } }))
    )
      conflict();
  }
  if (data.program) {
    const program = await Program.findById(data.program);
    if (!program || data.semester > program.semesters)
      fail(400, "Choose a valid program and semester.");
    data.department = program.department;
    if (
      key === "enrollments" &&
      (!current ||
        ["program", "batch", "semester", "section"].some(
          (k) => String(current[k]) !== String(data[k]),
        ))
    ) {
      if (
        current &&
        (await SectionMove.exists({
          enrollment: current._id,
          status: { $in: ["Scheduled", "Review"] },
        }))
      )
        fail(409, "Cancel the scheduled move first.");
      await checkSeats(data);
    }
    if (key === "courses" && current) {
      const changed = (keys) => keys.some((k) => String(current[k]) !== String(data[k]));
      if (
        current.elective &&
        changed(["program", "batch", "semester", "section", "code", "name", "credits"])
      )
        fail(409, "Linked elective details are fixed.");
      if (
        changed(["program", "batch", "semester", "section", "faculty"]) &&
        ((await Slot.exists({ course: current._id })) ||
          (await Exam.exists({ course: current._id })))
      )
        fail(409, "Remove scheduled classes before changing the teacher or cohort.");
      if (
        changed(["program", "batch", "semester", "section", "credits", "code"]) &&
        ((await Exam.exists({ course: current._id })) ||
          (await Lesson.exists({ course: current._id })) ||
          (await Assignment.exists({ course: current._id })) ||
          (await Notice.exists({ course: current._id })) ||
          (await Mark.exists({ course: current._id })) ||
          (await Attendance.exists({ course: current._id })))
      )
        fail(409, "Existing academic records lock this course’s code, credits and cohort.");
    }
    if (key === "enrollments" && current && current.section !== data.section) {
      if (current.elective) fail(409, "Use a reviewed section transfer for elective students.");
      const { program, batch, semester, student } = current;
      const targetPlans = await FeePlan.distinct("_id", {
        program: data.program,
        batch: data.batch,
        semester: data.semester,
      });
      const relevant = await Course.distinct("_id", {
        program,
        batch,
        semester,
        section: current.section,
      });
      if (
        current.sectionSince ||
        current.term ||
        (await Intake.exists({ plan: { $in: targetPlans }, section: data.section })) ||
        (await RegisterClock.exists({ roster: student })) ||
        (await Attendance.exists({ student })) ||
        (await Mark.exists({ student })) ||
        (await Exam.exists({ "candidates.student": student })) ||
        (await Assignment.exists({ course: { $in: relevant } }))
      )
        fail(409, "Use the department head’s section transfer workflow.");
    }
    if (key === "enrollments" && current && String(current.student) !== data.student)
      fail(409, "Create a new enrollment for a different student.");
    if (
      key === "enrollments" &&
      current?.term &&
      (current.semester !== data.semester ||
        String(current.program) !== data.program ||
        current.batch !== data.batch)
    )
      fail(409, "Use semester promotion for a session-linked enrollment.");
    if (actor.role === "hod" && String(actor.department) !== String(data.department))
      fail(403, "Outside your department.");
    const role = key === "courses" ? "faculty" : "student";
    if (!(await User.exists({ _id: data[role], role, active: true, department: data.department })))
      fail(400, "Choose an active " + role + " account in this department.");
  }
  return data;
}
export async function savePerson(data, current, passwordHash) {
  const { guardian, designation, phone, ...account } = data;
  if (!current) await seats(account.role);
  const user = current || new User({ ...account, passwordHash });
  if (current) {
    if (user.email !== account.email) {
      await Subscription.deleteOne({ user: user._id });
      await Family.deleteMany({ $or: [{ student: user._id }, { parent: user._id }] });
      user.credentialVersion++;
      user.resetHash = undefined;
      user.resetExpires = undefined;
      user.resetRequestedAt = undefined;
    }
    user.set(account);
  }
  await user.save();
  const details =
    user.role === "student" ? { guardian } : { designation: designation || user.role };
  await profileModel(user.role).findOneAndUpdate(
    { user: user._id },
    { $set: { phone, ...details } },
    { upsert: true, runValidators: true },
  );
  return user;
}
// Serialize infrequent registry mutations so two transactions cannot orphan references.
export const mutationStats = { calls: 0, retries: 0, failed: 0, totalMs: 0 };
export async function mutate(fn, { auditPerRegister = false } = {}) {
  const started = performance.now();
  let attempts = 0;
  mutationStats.calls++;
  try {
    return await connection().transaction(async (session) => {
      if (attempts++) mutationStats.retries++;
      await connection()
        .collection("erp_registry_lock")
        .updateOne({ _id: "catalog" }, { $inc: { revision: 1 } }, { upsert: true, session });
      const result = await fn(session);
      if (!auditPerRegister) await logMutation(result);
      return result;
    });
  } catch (error) {
    mutationStats.failed++;
    throw error;
  } finally {
    mutationStats.totalMs += performance.now() - started;
  }
}
export async function target(key, id, actor) {
  const query = resources[key].findOne({ $and: [{ _id: id }, await scope(actor, key)] });
  if (key === "users") query.select("+credentialVersion");
  const doc = await query;
  if (!doc) fail(404, "Record unavailable.");
  return doc;
}

export function studentScope(enrollment) {
  if (!enrollment) return { _id: null };
  const { program, semester, section, department, batch } = enrollment;
  return {
    program,
    semester,
    section,
    department,
    batch,
    $or: [
      { elective: null },
      ...(enrollment.elective && enrollment.term
        ? [{ elective: enrollment.elective, electiveTerm: enrollment.term }]
        : []),
    ],
  };
}
