import { active, working, scaleFor, checkScore } from "../config/rules.js";
import { Exam, Mark, Supplement } from "../models/Teaching.js";
import { Enrollment } from "../models/Academic.js";
import { User } from "../models/User.js";
import { Lecture } from "../models/Lecture.js";
import { grade } from "../config/grading.js";
import { fail } from "../utils/http.js";
import { target, mutate } from "./registrar.js";
import { courseIds, today } from "./operations.js";
import { cohort, pageOf, summaries } from "./teaching.js";

const both = async (fn) => [...(await fn(Exam)), ...(await fn(Supplement))];
const one = async (filter) => (await Exam.findOne(filter)) || (await Supplement.findOne(filter));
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
    source: e.source,
    minimum: e.minimum,
    publishAt: e.publishAt,
    publishedAt: e.publishedAt,
  };
}
async function find(actor, id) {
  const exam = await one({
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
  const exams = await both((Model) =>
    Model.find(where)
      .populate("invigilator", "name")
      .populate("course", "code name batch section semester")
      .lean(),
  );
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
          backlog: e.candidates.filter((c) => c.backlog && !c.nextExam).length,
          count: e.candidates.length,
          pending: e.candidates.filter((c) => c.request && !c.decision).length,
        };
      const c = e.candidates.find((c) => same(c.student, actor._id));
      return {
        ...row,
        seat: c.seat,
        attendance: c.attendance,
        rollNumber: c.rollNumber,
        ...(e.phase === "Published"
          ? {
              held: c.held,
              request: c.request,
              decision: c.decision,
              ...(!c.held
                ? {
                    ...grade(c.result || marks.find((m) => same(m.course, e.course._id))),
                    backlog: c.backlog,
                    transferred: !!c.nextExam,
                    previousResult: c.previousResult,
                  }
                : {}),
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
      ? await one({ _id: id, invigilator: actor._id, phase: "Scheduled" })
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
    attendance: c.attendance,
    backlog: c.backlog,
    transferred: !!c.nextExam,
    ...grade(c.result || (e.source ? null : index.get(c.student.id))),
  }));
  const exam = summary(e, course);
  exam.moderation = e.moderation;
  exam.backlog = e.candidates.filter((c) => c.backlog && !c.nextExam).length;
  exam.scale = e.scale || (await scaleFor(course._id));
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
    const {
      course: id,
      version,
      invigilatorEmail,
      source,
      supplement,
      internalMax,
      checkAttendance,
      ...fields
    } = input;
    const course = await target("courses", id, actor);
    const parent = source ? await find(actor, source) : null;
    if (supplement && !parent) fail(400, "Select a source exam.");
    const old = parent
      ? supplement
        ? await Supplement.findOne({ _id: supplement, source, course: id })
        : null
      : await Exam.findOne({ course: id });
    if (supplement && !old) fail(404, "Supplementary schedule unavailable.");
    if (parent)
      requireState(
        same(parent.course, id) && parent.phase === "Published" && fields.date > parent.date,
        "Choose a date after the published exam.",
      );
    const scale = old?.scale || parent?.scale || (await scaleFor(id));
    if (internalMax != null && internalMax !== scale.internal) {
      requireState(
        !parent && !(await Mark.exists({ course: id })),
        "Existing marks lock the examination pattern.",
      );
      scale.internal = internalMax;
      scale.external = 100 - internalMax;
    }
    if (!working(fields.date)) fail(400, "Choose an academic working day.");
    if (
      fields.examType &&
      fields.examType !== old?.examType &&
      !active().examTypes.includes(fields.examType)
    )
      fail(400, "Choose a configured examination type.");
    requireState(
      old ? old.phase === "Scheduled" && old.__v === version : version === null,
      "Refresh the schedule. Use a published register for supplementary exams.",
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
    const enrolled = parent
      ? parent.candidates.filter((c) => (old ? same(c.nextExam, old.id) : c.backlog && !c.nextExam))
      : await Enrollment.find(cohort(course)).sort({ rollNumber: 1 }).lean();
    const minimum = parent ? null : checkAttendance ? active().attendanceMinimum : null;
    const attendance = minimum ? await summaries({ course: course._id }, "student") : null;
    if (minimum) {
      const blocked = enrolled.filter((r) => {
        const a = attendance(r.student);
        return !a.held || a.low;
      });
      if (blocked.length)
        fail(
          409,
          "Attendance must reach " +
            minimum +
            "% before seating. Check " +
            blocked
              .slice(0, 8)
              .map((r) => r.rollNumber)
              .join(", ") +
            " (" +
            blocked.length +
            " blocked).",
        );
    }
    requireState(
      enrolled.length > 0 && enrolled.length <= fields.capacity,
      "Check enrollment and room capacity. Every candidate needs a seat.",
    );
    const candidates = enrolled.map(({ student, rollNumber }, i) => ({
      student,
      rollNumber,
      seat: i + 1,
      attendance: attendance?.(student).percent,
      result: old?.candidates.find((c) => same(c.student, student))?.result,
    }));
    const marks = await Mark.find({ course: id }).lean();
    requireState(
      parent || marks.every((m) => candidates.some((c) => same(c.student, m.student))),
      "A graded student is outside the current roster.",
    );
    const overlaps = await both((Model) =>
      Model.find({
        ...(old ? { _id: { $ne: old._id } } : {}),
        date: fields.date,
        start: { $lt: fields.end },
        end: { $gt: fields.start },
      })
        .populate("course", "faculty")
        .lean(),
    );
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
    const exam =
      old || (parent ? new Supplement({ course: id, source }) : new Exam({ course: id }));
    if (parent && !old) {
      for (const c of enrolled) c.nextExam = exam._id;
      await parent.save();
    }
    exam.set({ ...fields, scale, minimum, invigilator, candidates, updatedBy: actor._id });
    if (old) exam.increment();
    await exam.save();
    if (!parent) await Mark.updateMany({ course: id }, { $set: { withheld: true } });
    return { id: exam.id };
  });
}
async function publish(e) {
  requireState(e.phase === "Approved");
  const marks = await Mark.find({ course: e.course }).lean();
  const index = new Map(marks.map((m) => [String(m.student), m]));
  const writes = [];
  for (const c of e.candidates) {
    const current = index.get(String(c.student));
    const score = e.source ? c.result : current;
    requireState(score && grade(score).total != null, "Incomplete candidate marks.");
    c.result = {
      internal: score.internal,
      external: score.external,
      scale: score.scale || e.scale,
    };
    if (c.held) continue;
    writes.push({
      updateOne: {
        filter: { course: e.course, student: c.student },
        update: {
          $set: { ...c.result, updatedBy: e.updatedBy, withheld: false },
          $inc: { __v: 1 },
        },
        upsert: true,
      },
    });
  }
  if (writes.length) await Mark.bulkWrite(writes);
  e.phase = "Published";
  e.publishedAt = new Date();
  e.publishAt = undefined;
}
// Release on the first authenticated academic read after the deadline, including after a cold start.
export async function publishDue(req, res, next) {
  if (
    req.method !== "GET" ||
    !/^\/(dashboard|exams|marks|performance|insights|documents|family|administration|support|desk)(\/|$)/.test(
      req.path,
    )
  )
    return next();
  const due = { phase: "Approved", publishAt: { $lte: new Date() } };
  for (const Model of [Exam, Supplement]) {
    const pending = await Model.find(due).select("_id").lean();
    for (const { _id } of pending)
      await mutate(async () => {
        const e = await Model.findOne({ ...due, _id });
        if (e) {
          await publish(e);
          e.increment();
          await e.save();
        }
        return { id: _id };
      });
  }
  next();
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
      const scale = e.scale || (await scaleFor(e.course));
      checkScore(scale, input);
      if (e.source || action === "resolve")
        c.result = { internal: input.internal, external: input.external, scale };
      if (e.source && action === "score") return;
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
          e.phase === "Scheduled" &&
            (e.source ? !e.candidates.some((x) => x.result) : !(await Mark.exists(key))),
          "Only an ungraded schedule can be cancelled.",
        );
        if (e.source) {
          const parent = await find(actor, e.source);
          for (const r of parent.candidates) if (same(r.nextExam, e.id)) r.nextExam = undefined;
          await parent.save();
        }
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
        const graded = e.source
          ? e.candidates.filter((r) => grade(r.result).total != null).length
          : await Mark.countDocuments({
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
        e.moderation.push({ action, note: input.note, by: actor.name, at: new Date() });
        e.phase = action === "approve" ? "Approved" : "Scheduled";
        break;
      case "release":
        requireState(e.phase === "Approved");
        if (input.publishAt && Date.parse(input.publishAt) <= Date.now())
          fail(400, "Choose a future release time.");
        e.publishAt = input.publishAt || undefined;
        break;
      case "publish":
        e.updatedBy = actor._id;
        await publish(e);
        break;
      case "backlog":
      case "withdraw": {
        requireState(
          e.phase === "Published" && c && !c.held && !c.nextExam && (!c.request || c.decision),
          "Only released results without a pending review can be registered.",
        );
        const m =
          c.result || (await Mark.findOne({ ...key, student: c.student, withheld: { $ne: true } }));
        requireState(
          grade(m).points === 0 && !!c.backlog === (action === "withdraw"),
          "Only a failed attempt can be registered once.",
        );
        if (!c.result) c.result = { internal: m.internal, external: m.external, scale: m.scale };
        c.backlog = action === "backlog";
        break;
      }
      case "hold":
        requireState(["Approved", "Published"].includes(e.phase) && !c.nextExam && !c.backlog);
        c.held = input.held;
        if (e.phase === "Published")
          await Mark.updateOne(
            { ...key, student: c.student },
            { $set: { withheld: c.held, ...(!c.held && c.result ? c.result : {}) } },
          );
        break;
      case "request":
        requireState(
          e.phase === "Published" && !c.held && !c.request && !c.backlog && !c.nextExam,
          "A released result can be reviewed once.",
        );
        c.request = input.note;
        break;
      case "resolve":
        requireState(e.phase === "Published" && c.request && !c.decision && !c.held);
        c.previousResult = grade(c.result || (await Mark.findOne({ ...key, student: c.student })));
        c.original = c.previousResult.total;
        c.decision = input.note;
        await write(false);
        break;
      default:
        fail(400, "Unknown action.");
    }
    e.updatedBy = actor._id;
    e.markModified("updatedBy");
    e.increment();
    await e.save();
    return { id: e.id };
  });
}
