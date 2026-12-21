import { active, working, scaleFor, checkScore } from "../config/rules.js";
import { Exam, Mark } from "../models/Teaching.js";
import { Enrollment } from "../models/Academic.js";
import { User } from "../models/User.js";
import { Lecture } from "../models/Lecture.js";
import { grade } from "../config/grading.js";
import { fail } from "../utils/http.js";
import { target, mutate } from "./registrar.js";
import { courseIds, today } from "./operations.js";
import { cohort, pageOf } from "./teaching.js";

const same = (a, b) => String(a) === String(b);
const match = (q, ...values) => values.join(" ").toLowerCase().includes(q.toLowerCase());
const requireState = (ok, text = "Refresh the exam and check its current status.") => {
  if (!ok) fail(409, text);
};
function summary(e, c) {
  return {
    _id: e._id,
    version: e.__v,
    title: e.title,
    examType: e.examType,
    course: c._id,
    code: c.code,
    name: c.name,
    group: [c.batch, "S" + c.semester, c.section].join(" · "),
    date: e.date,
    start: e.start,
    end: e.end,
    room: e.room,
    capacity: e.capacity,
    phase: e.phase,
  };
}
async function find(actor, id) {
  const exam = await Exam.findOne({
    _id: id,
    ...(actor.role === "student"
      ? { "candidates.student": actor._id }
      : { course: { $in: await courseIds(actor) } }),
  });
  if (!exam) fail(404, "Exam unavailable.");
  return exam;
}
export async function examList(actor, q) {
  const student = actor.role === "student";
  const duty = q.filter === "Duties";
  const where = duty
    ? { invigilator: actor._id, phase: "Scheduled" }
    : student
      ? { "candidates.student": actor._id }
      : { course: { $in: await courseIds(actor) } };
  if (q.filter && !duty) where.phase = q.filter;
  const exams = await Exam.find(where)
    .populate("invigilator", "name")
    .populate("course", "code name batch section semester")
    .lean();
  const marks = student
    ? await Mark.find({
        student: actor._id,
        course: { $in: exams.map((e) => e.course._id) },
        withheld: { $ne: true },
      }).lean()
    : [];
  const rows = exams
    .map((e) => {
      const row = summary(e, e.course);
      if (!student)
        return {
          ...row,
          duty,
          invigilator: e.invigilator?.name,
          count: e.candidates.length,
          pending: e.candidates.filter((c) => c.request && !c.decision).length,
        };
      const c = e.candidates.find((c) => same(c.student, actor._id));
      return {
        ...row,
        seat: c.seat,
        rollNumber: c.rollNumber,
        ...(e.phase === "Published"
          ? {
              held: c.held,
              request: c.request,
              decision: c.decision,
              ...(!c.held ? grade(marks.find((m) => same(m.course, e.course._id))) : {}),
            }
          : {}),
      };
    })
    .filter((r) => match(q.q, r.title, r.code, r.name, r.room, r.group));
  return pageOf(rows, q);
}
export async function seating(actor, id) {
  const duty =
    actor.role === "faculty"
      ? await Exam.findOne({ _id: id, invigilator: actor._id, phase: "Scheduled" })
      : null;
  const e = duty || (await find(actor, id));
  await e.populate("course", "code name batch section semester");
  await e.populate("candidates.student", "name");
  return {
    exam: summary(e, e.course),
    items: e.candidates.map((c) => ({
      seat: c.seat,
      rollNumber: c.rollNumber,
      name: c.student.name,
    })),
  };
}
export async function roster(actor, id, q) {
  const e = await find(actor, id);
  const course = await target("courses", e.course, actor);
  const index = new Map(
    (await Mark.find({ course: e.course }).lean()).map((m) => [String(m.student), m]),
  );
  await e.populate("candidates.student", "name");
  const rows = e.candidates.map((c) => ({
    _id: c.student._id,
    name: c.student.name,
    rollNumber: c.rollNumber,
    seat: c.seat,
    held: c.held,
    request: c.request,
    decision: c.decision,
    original: c.original,
    ...grade(index.get(c.student.id)),
  }));
  const exam = summary(e, course);
  exam.scale = await scaleFor(course._id);
  if (e.invigilator) {
    const person = await User.findById(e.invigilator).select("name email active");
    exam.invigilator = person?.name;
    if (["admin", "super_admin", "hod"].includes(actor.role)) exam.invigilatorEmail = person?.email;
  }
  if (!q) return { exam, items: rows };
  const filtered = rows.filter(
    (r) =>
      match(q.q, r.name, r.rollNumber) &&
      (!q.filter ||
        (q.filter === "Held"
          ? r.held
          : q.filter === "Requests"
            ? r.request && !r.decision
            : r.total === null)),
  );
  const complete = rows.filter((r) => r.total !== null);
  const passed = complete.filter((r) => r.points > 0).length;
  const stats = {
    graded: complete.length,
    passed,
    average: complete.length
      ? Number((complete.reduce((n, r) => n + r.total, 0) / complete.length).toFixed(1))
      : null,
    highest: complete.length ? Math.max(...complete.map((r) => r.total)) : null,
    bands: complete.reduce((counts, r) => {
      counts[r.letter] = (counts[r.letter] || 0) + 1;
      return counts;
    }, {}),
  };
  return { ...pageOf(filtered, q), exam, stats, missing: rows.length - complete.length };
}
export function schedule(actor, input) {
  return mutate(async () => {
    const { course: id, version, invigilatorEmail, ...fields } = input;
    const course = await target("courses", id, actor);
    const old = await Exam.findOne({ course: id });
    if (!working(fields.date)) fail(400, "Choose an academic working day.");
    if (
      fields.examType &&
      fields.examType !== old?.examType &&
      !active().examTypes.includes(fields.examType)
    )
      fail(400, "Choose a configured examination type.");
    requireState(
      old ? old.phase === "Scheduled" && old.__v === version : version === null,
      "Only one exam per course is supported. Refresh before editing.",
    );
    let invigilator = old?.invigilator;
    if (invigilatorEmail === null) invigilator = null;
    if (invigilatorEmail) {
      const person = await User.findOne({
        email: invigilatorEmail,
        role: "faculty",
        active: true,
        department: course.department,
      });
      if (!person) fail(400, "Choose an active faculty member in the course department.");
      invigilator = person._id;
    }
    if (
      await Lecture.exists({
        date: fields.date,
        instructor: { $in: [course.faculty, invigilator].filter(Boolean) },
        start: { $lt: fields.end },
        end: { $gt: fields.start },
        completedAt: null,
      })
    )
      fail(409, "A faculty member has a substitute assignment at this time.");
    const enrolled = await Enrollment.find(cohort(course)).sort({ rollNumber: 1 }).lean();
    requireState(
      enrolled.length > 0 && enrolled.length <= fields.capacity,
      "Check enrollment and room capacity. Every candidate needs a seat.",
    );
    const candidates = enrolled.map(({ student, rollNumber }, i) => ({
      student,
      rollNumber,
      seat: i + 1,
    }));
    const marks = await Mark.find({ course: id }).lean();
    requireState(
      marks.every((m) => candidates.some((c) => same(c.student, m.student))),
      "A graded student is outside the current roster.",
    );
    const overlaps = await Exam.find({
      course: { $ne: id },
      date: fields.date,
      start: { $lt: fields.end },
      end: { $gt: fields.start },
    })
      .populate("course", "faculty")
      .lean();
    const ids = new Set(candidates.map((c) => String(c.student)));
    requireState(
      !overlaps.some(
        (e) =>
          e.room === fields.room ||
          same(e.course.faculty, course.faculty) ||
          same(e.invigilator, course.faculty) ||
          (invigilator &&
            (same(invigilator, e.course.faculty) || same(invigilator, e.invigilator))) ||
          e.candidates.some((c) => ids.has(String(c.student))),
      ),
      "Room, teacher, invigilator or student timetable conflict.",
    );
    const exam = old || new Exam({ course: id });
    exam.set({ ...fields, invigilator, candidates, updatedBy: actor._id });
    if (old) exam.increment();
    await exam.save();
    await Mark.updateMany({ course: id }, { $set: { withheld: true } });
    return { id: exam.id };
  });
}
export function changeExam(actor, id, action, input) {
  return mutate(async () => {
    const e = await find(actor, id);
    requireState(e.__v === input.version);
    const key = { course: e.course };
    const c = e.candidates.find((r) =>
      same(r.student, actor.role === "student" ? actor._id : input.student),
    );
    if (input.student && !c) fail(404, "Candidate unavailable.");
    const write = async (withheld) => {
      const scale = await scaleFor(e.course);
      checkScore(scale, input);
      return Mark.findOneAndUpdate(
        { ...key, student: c.student },
        {
          $set: {
            scale,
            internal: input.internal,
            external: input.external,
            updatedBy: actor._id,
            withheld,
          },
          $inc: { __v: 1 },
        },
        { upsert: true, runValidators: true },
      );
    };
    switch (action) {
      case "cancel":
        requireState(
          e.phase === "Scheduled" && !(await Mark.exists(key)),
          "Only an ungraded schedule can be cancelled.",
        );
        await e.deleteOne();
        return { id: e.id };
      case "score":
        requireState(e.phase === "Scheduled");
        await write(true);
        break;
      case "submit": {
        requireState(
          e.phase === "Scheduled" && e.date <= today(),
          "Submit results on or after the exam date.",
        );
        const graded = await Mark.countDocuments({
          ...key,
          student: { $in: e.candidates.map((c) => c.student) },
          internal: { $ne: null },
          external: { $ne: null },
        });
        requireState(
          graded === e.candidates.length,
          "Complete all candidate marks before submission.",
        );
        e.phase = "Submitted";
        break;
      }
      case "approve":
      case "return":
        requireState(e.phase === "Submitted");
        e.phase = action === "approve" ? "Approved" : "Scheduled";
        break;
      case "publish":
        requireState(e.phase === "Approved");
        await Mark.updateMany(
          { ...key, student: { $in: e.candidates.filter((r) => !r.held).map((r) => r.student) } },
          { $set: { withheld: false } },
        );
        e.phase = "Published";
        break;
      case "hold":
        requireState(["Approved", "Published"].includes(e.phase));
        c.held = input.held;
        if (e.phase === "Published")
          await Mark.updateOne({ ...key, student: c.student }, { $set: { withheld: c.held } });
        break;
      case "request":
        requireState(
          e.phase === "Published" && !c.held && !c.request,
          "A released result can be reviewed once.",
        );
        c.request = input.note;
        break;
      case "resolve":
        requireState(e.phase === "Published" && c.request && !c.decision && !c.held);
        c.original = grade(await Mark.findOne({ ...key, student: c.student })).total;
        c.decision = input.note;
        await write(false);
        break;
      default:
        fail(400, "Unknown action.");
    }
    e.updatedBy = actor._id;
    e.increment();
    await e.save();
    return { id: e.id };
  });
}
