import { Correction, Attendance } from "../models/Teaching.js";
import { Enrollment } from "../models/Academic.js";
import { attendanceCourse } from "./lectures.js";
import { mutate } from "./registrar.js";
import { saveRegister } from "./teaching.js";
import { registerScope, timing, conflict } from "./registerClock.js";
import { fail } from "../utils/http.js";
export async function corrections(actor) {
  const student = actor.role === "student";
  const where = student
    ? { student: actor._id }
    : actor.role === "faculty"
      ? { author: actor._id }
      : { department: actor.department || null };
  const rows = Correction.find(where)
    .sort({ status: 1, createdAt: -1 })
    .limit(100)
    .populate("course", "code section");
  if (student) rows.select("date period course before proposed status updatedAt");
  else rows.populate("student author", "name");
  return rows.lean();
}
export async function requestCorrection(actor, input) {
  return mutate(async () => {
    const { course, date, period, student, version, proposed } = input;
    const subject = await attendanceCourse(actor, input);
    if (!(await timing({ course, date, period })).locked)
      fail(409, "Use the open register to edit this class.");
    if (
      !(await Enrollment.exists({
        $and: [await registerScope(subject, date, period), { student }],
      }))
    )
      fail(404, "Student unavailable.");
    const previous = await Attendance.findOne({ course, date, period, student });
    if ((previous?.__v ?? null) !== version) conflict();
    if (previous?.status === proposed) fail(400, "Select a different status.");
    const row = await Correction.create({
      ...input,
      before: previous?.status || "Unmarked",
      department: subject.department,
      author: actor._id,
    });
    return { id: row.id };
  });
}
export async function decideCorrection(actor, { request, approve, decision }) {
  return mutate(async () => {
    const row = await Correction.findOne({
      _id: request,
      status: "Pending",
      department: actor.department || null,
    });
    if (!row) fail(409, "Request unavailable or already resolved.");
    if (row.author.equals(actor._id)) fail(403, "An independent decision is required.");
    if (approve)
      await saveRegister(actor, "attendance", {
        course: String(row.course),
        date: row.date,
        period: row.period,
        reason: decision,
        rows: [
          { student: String(row.student), status: row.proposed, version: row.version ?? null },
        ],
      });
    row.status = approve ? "Approved" : "Rejected";
    row.reviewer = actor._id;
    row.decision = decision;
    await row.save();
    return { id: row.id };
  });
}
