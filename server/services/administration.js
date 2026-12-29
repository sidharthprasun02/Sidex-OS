import { seats } from "../config/tenant.js";
import { active } from "../config/rules.js";
import { grade } from "../config/grading.js";
import { Mark } from "../models/Teaching.js";
import { Course } from "../models/Academic.js";
import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { AcademicTerm, Program, Enrollment, StudentProfile } from "../models/Academic.js";
import { User } from "../models/User.js";
import { SectionMove } from "../models/SectionMove.js";
import { checkSeats, mutate } from "./registrar.js";
import { today } from "./operations.js";
import { fail } from "../utils/http.js";

export async function addTerm(data) {
  return mutate(async () => {
    if (data.end < data.start) fail(400, "The end date must be on or after the start date.");
    if (await AcademicTerm.exists({ start: { $lte: data.end }, end: { $gte: data.start } }))
      fail(409, "Another academic session overlaps these dates.");
    return { id: (await AcademicTerm.create(data)).id };
  });
}
async function resolve(data, promote) {
  const program = await Program.findOne({ code: data.code });
  const term = await AcademicTerm.findById(data.term);
  if (!program || !term) fail(400, "Choose a valid session and program code.");
  if (term.end < today()) fail(409, "This session has ended.");
  if (promote && term.start > today())
    fail(409, "Promotions take effect immediately. Choose the current session.");
  if (data.semester + Number(promote) > program.semesters)
    fail(400, "Semester exceeds the program length.");
  const cohort = {
    program: program._id,
    department: program.department,
    batch: data.batch,
    section: data.section,
    semester: data.semester,
  };
  return { term, cohort, program: program.name };
}
const fingerprint = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function importStudents(data) {
  const { rows, confirm } = data;
  const emails = rows.map((r) => r.email),
    rolls = rows.map((r) => r.rollNumber);
  if (new Set(emails).size !== rows.length || new Set(rolls).size !== rows.length)
    fail(400, "Each email and roll number must be unique.");
  async function check() {
    const details = await resolve(data, false);
    await checkSeats(details.cohort, rows.length);
    if (
      (await User.exists({ email: { $in: emails } })) ||
      (await Enrollment.exists({ rollNumber: { $in: rolls } }))
    )
      fail(409, "An email or roll number already exists. No rows imported.");
    const digest = fingerprint([details.cohort, details.term.id, rows]);
    if (confirm && digest !== confirm) fail(409, "The import has changed. Preview again.");
    return { ...details, digest };
  }
  const preview = await check();
  if (!confirm) return { digest: preview.digest, program: preview.program, items: rows };
  const credentials = emails.map((email) => ({
    email,
    password: randomBytes(15).toString("base64url"),
  }));
  const hashes = [];
  for (const c of credentials) hashes.push(await bcrypt.hash(c.password, 12));
  return mutate(async () => {
    const { cohort, term } = await check();
    await seats("student", rows.length);
    const accounts = await User.insertMany(
      rows.map((r, i) => ({
        name: r.name,
        email: r.email,
        role: "student",
        department: cohort.department,
        passwordHash: hashes[i],
        mustChangePassword: true,
      })),
    );
    await StudentProfile.insertMany(accounts.map((a) => ({ user: a._id })));
    await Enrollment.insertMany(
      accounts.map((a, i) => ({
        ...cohort,
        student: a._id,
        rollNumber: rows[i].rollNumber,
        term: term._id,
      })),
    );
    return { id: term.id, saved: accounts.length, credentials };
  });
}
export async function advance(actor, data) {
  async function check() {
    const { cohort, term, program } = await resolve(data, true);
    const rows = await Enrollment.find(cohort)
      .sort({ rollNumber: 1 })
      .populate("student", "name")
      .populate("term", "start")
      .limit(201);
    if (!rows.length || rows.length > 200) fail(400, "Select a class with 1 to 200 students.");
    if (
      await SectionMove.exists({
        enrollment: { $in: rows.map((r) => r._id) },
        status: { $in: ["Scheduled", "Review"] },
      })
    )
      fail(409, "Resolve scheduled section changes before promotion.");
    await checkSeats({ ...cohort, semester: cohort.semester + 1 }, rows.length);
    if (rows.some((r) => r.term && r.term.start >= term.start))
      fail(409, "Choose a later session than the current enrollment.");
    const items = rows.map((r) => ({
      id: r.id,
      rollNumber: r.rollNumber,
      name: r.student.name,
      student: r.student.id,
      updated: r.updatedAt,
    }));
    const rules = active();
    if (rules.requireResults || rules.maxBacklogs !== null) {
      const courses = await Course.find({
        program: cohort.program,
        semester: { $lte: cohort.semester },
      })
        .select("semester batch section elective electiveTerm")
        .lean();
      const current = courses.filter(
        (c) =>
          c.semester === cohort.semester &&
          c.batch === cohort.batch &&
          c.section === cohort.section,
      );
      const marks = await Mark.find({
        student: { $in: items.map((i) => i.student) },
        course: { $in: courses.map((c) => c._id) },
        withheld: { $ne: true },
      }).lean();
      const released = new Set(),
        failed = new Map();
      for (const m of marks) {
        const result = grade(m);
        if (result.total === null) continue;
        released.add(m.student + ":" + m.course);
        if (!result.points) failed.set(String(m.student), (failed.get(String(m.student)) || 0) + 1);
      }
      if (
        rules.requireResults &&
        (!current.length ||
          rows.some((r) => {
            const required = current.filter(
              (c) =>
                !c.elective ||
                (c.elective.equals(r.elective) && c.electiveTerm?.equals(r.term?._id)),
            );
            return (
              !required.length || required.some((c) => !released.has(r.student.id + ":" + c._id))
            );
          }))
      )
        fail(409, "Promotion requires released results for all current courses.");
      if (
        rules.maxBacklogs !== null &&
        items.some((i) => (failed.get(i.student) || 0) > rules.maxBacklogs)
      )
        fail(409, "Promotion blocked by the configured backlog limit.");
    }
    const offered = await Course.find(cohort)
      .select("elective electiveTerm")
      .sort({ _id: 1 })
      .lean();
    const archives = rows.map((r) => ({
      program: r.program,
      section: r.section,
      batch: r.batch,
      start: r.sectionSince,
      electiveSince: r.electiveSince,
      courses: offered
        .filter(
          (c) =>
            !c.elective || (c.elective.equals(r.elective) && c.electiveTerm?.equals(r.term?._id)),
        )
        .map((c) => c._id),
    }));
    const digest = fingerprint([cohort, term.id, items, rules.version, archives]);
    if (data.confirm && data.confirm !== digest) fail(409, "The class has changed. Preview again.");
    return { digest, items, program, cohort, term, archives };
  }
  if (!data.confirm) {
    const { items, digest, program } = await check();
    return { items, digest, program };
  }
  return mutate(async () => {
    const { items, cohort, term, archives } = await check();
    const date = new Date();
    const result = await Enrollment.bulkWrite(
      items.map((item, i) => ({
        updateOne: {
          filter: { ...cohort, _id: item.id, updatedAt: item.updated },
          update: {
            $set: { term: term._id },
            $unset: { elective: 1, electiveSince: 1 },
            $inc: { semester: 1 },
            $push: {
              transitions: {
                from: data.semester,
                to: data.semester + 1,
                actor: actor._id,
                term: term._id,
                date,
                archive: archives[i],
              },
            },
          },
        },
      })),
    );
    if (result.modifiedCount !== items.length) fail(409, "Roster changed. Preview again.");
    return { id: term.id, saved: items.length };
  });
}
