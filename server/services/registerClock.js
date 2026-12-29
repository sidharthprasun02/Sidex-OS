import { Attendance, RegisterClock, RegisterChange } from "../models/Teaching.js";
import { Enrollment } from "../models/Academic.js";
import { working } from "../config/rules.js";
import { fail } from "../utils/http.js";

export const expired = (deadline, now = Date.now()) => now >= Number(deadline);
const locked = () =>
  fail(409, "Attendance locked. Contact your department head.", "ATTENDANCE_LOCKED");
export const conflict = () =>
  fail(409, "Someone changed this register. Reload it before saving.", "VERSION_CONFLICT");
async function readClock(key) {
  const saved = await RegisterClock.findOne(key).lean();
  if (saved) return saved;
  const original = await Attendance.findOne(key).sort({ createdAt: 1 }).select("createdAt").lean();
  if (!original) return null;
  const first = original.createdAt;
  return { firstMarkedAt: first, lockedAt: first ? new Date(+first + 86400000) : new Date(0) };
}
export async function timing({ course, date, period }) {
  const record = await readClock({ course, date, period });
  return {
    serverNow: new Date(),
    firstMarkedAt: record?.firstMarkedAt,
    lockedAt: record?.lockedAt,
    locked: !!record && expired(record.lockedAt),
  };
}
// A saved roster is authoritative even after a student moves or advances.
export async function registerScope(subject, date, period) {
  const clock = await RegisterClock.findOne({ course: subject._id, date, period })
    .select("roster")
    .lean();
  if (clock) return { student: { $in: clock.roster } };
  return initialScope(subject, date);
}
export function initialScope(subject, date) {
  const { program, batch, semester, section } = subject;
  return {
    program,
    batch,
    semester,
    ...(subject.elective
      ? { elective: subject.elective, term: subject.electiveTerm, electiveSince: { $lte: date } }
      : {}),
    $and: [
      {
        $or: [
          {
            section,
            $or: [{ sectionSince: { $exists: false } }, { sectionSince: { $lte: date } }],
          },
          {
            sectionHistory: {
              $elemMatch: {
                $or: [{ program }, { program: { $exists: false } }],
                from: section,
                semester,
                start: { $lte: date },
                end: { $gt: date },
              },
            },
          },
        ],
      },
    ],
  };
}
// Called inside the catalogue transaction after the row writes have been prepared.
export async function guardRegister(actor, subject, key, rows, previous, reason) {
  if (!working(key.date) || key.date > new Date(Date.now() + 19800000).toISOString().slice(0, 10))
    fail(400, "Invalid teaching date.");
  if (reason && (actor.role !== "hod" || String(subject.department) !== String(actor.department)))
    fail(403, "Department head required.");
  let clock = await readClock(key);
  if (clock && !reason && expired(clock.lockedAt)) locked();
  if (!clock?._id) {
    const roster = await Enrollment.distinct(
      "student",
      await registerScope(subject, key.date, key.period),
    );
    const now = new Date();
    clock = await RegisterClock.create({
      ...key,
      ...(clock || { firstMarkedAt: now, lockedAt: new Date(+now + 86400000) }),
      teacher: actor.role === "faculty" ? actor._id : subject.faculty,
      roster,
      editor: actor._id,
    });
  }
  const statuses = new Map(previous.map((r) => [String(r.student), r.status]));
  await RegisterChange.create({
    register: clock._id,
    revision: clock.revision + 1,
    department: subject.department,
    editor: actor._id,
    reason,
    changes: rows.map((r) => ({
      student: r.student,
      before: statuses.get(String(r.student)) || "Unmarked",
      after: r.status,
    })),
  });
  return async () => {
    const result = await RegisterClock.updateOne(
      {
        _id: clock._id,
        revision: clock.revision,
        ...(reason ? {} : { $expr: { $gt: ["$lockedAt", "$$NOW"] } }),
      },
      { $inc: { revision: 1 }, $set: { editor: actor._id } },
    );
    if (result.matchedCount !== 1) locked();
  };
}
