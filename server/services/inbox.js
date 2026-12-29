import { unmarkedFor } from "./unmarked.js";
import { Release } from "../models/Support.js";
import { SectionMove } from "../models/SectionMove.js";
import { Course } from "../models/Academic.js";
import { enabled } from "../config/tenant.js";
import { createHash } from "node:crypto";
import { Assignment, Submission, Invoice, Notice, InboxRead } from "../models/Operations.js";
import { Correction, scheduledExams } from "../models/Teaching.js";
import { Application } from "../models/Careers.js";
import { readyBooks } from "./campus.js";
import { Allocation } from "../models/Campus.js";
import { Event } from "../models/Institution.js";
import { courseIds, noticesFor, today } from "./operations.js";

export async function inboxItems(user, remindersOnly = false) {
  const rows = [],
    day = today(),
    student = user._id;
  const offset = (n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
  const upcoming = { $gte: day, $lte: offset(3) },
    due = { ...upcoming, $gte: offset(-7) };
  function add(row, kind, path, title, date, detail, important = date <= day) {
    const _id = createHash("sha256")
      .update([student, kind, row._id, date, row.start].join("|"))
      .digest("hex");
    rows.push({ _id, kind, path, title, date, detail, important });
  }
  const head = user.role === "hod" && user.department;
  if (head || user.role === "faculty") {
    for (const r of await unmarkedFor(user, offset(-29), day)) {
      add(
        r,
        "Attendance",
        "/desk?view=lectures&date=" + r.date,
        "Attendance not started",
        r.date,
        [r.code, r.section, "Period " + r.period, r.start + "–" + r.end]
          .filter(Boolean)
          .join(" · "),
        true,
      );
    }
  }
  if (head || user.role === "student" || user.role === "faculty") {
    const scope = head
      ? { department: user.department, status: "Pending" }
      : {
          ...(user.role === "student" ? { student } : { author: student }),
          status: { $in: ["Approved", "Rejected"] },
          updatedAt: { $gte: new Date(Date.now() - 30 * 86400000) },
        };
    const updates = await Correction.find(scope)
      .select("date period status updatedAt course")
      .populate("course", "code")
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
    for (const item of updates)
      add(
        item,
        "Attendance",
        "/attendance",
        head
          ? "Attendance correction awaiting review"
          : "Attendance correction " + item.status.toLowerCase(),
        new Date(+item.updatedAt + 19800000).toISOString().slice(0, 10),
        [item.course?.code, item.date, "Period " + item.period, "Open Attendance corrections"]
          .filter(Boolean)
          .join(" · "),
        true,
      );
  }
  if (!remindersOnly) {
    if (
      user.role === "student" ||
      user.role === "faculty" ||
      (user.role === "hod" && user.department)
    ) {
      const personal = user.role === "student",
        head = user.role === "hod";
      const groups =
        personal || head
          ? []
          : await Course.find({ faculty: student }).select("program batch semester section").lean();
      const where = personal
        ? { student }
        : head
          ? { department: user.department }
          : groups.length
            ? {
                $or: groups.map(({ program, batch, semester, section }) => ({
                  program,
                  batch,
                  semester,
                  $or: [{ from: section }, { section }],
                })),
              }
            : { _id: null };
      const subjects = await courseIds(user);
      const changes = await Release.find({
        "entries.course": { $in: subjects },
        kind: { $nin: ["Scheduled", "Draft"] },
        createdAt: { $gte: new Date(Date.now() - 30 * 86400000) },
      })
        .select("kind entries createdAt")
        .sort({ createdAt: -1 })
        .limit(30)
        .lean();
      const own = new Set(subjects.map(String));
      for (const change of changes) {
        const matched = change.entries.filter((e) => own.has(String(e.course)));
        add(
          change,
          "Timetable",
          "/timetable",
          "Timetable · " + change.kind,
          new Date(+change.createdAt + 19800000).toISOString().slice(0, 10),
          matched
            .slice(0, 3)
            .map(
              (e) =>
                e.label +
                " · " +
                ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][e.day] +
                " " +
                e.start +
                " · " +
                e.room,
            )
            .join(" / ") + (matched.length > 3 ? " …" : ""),
          true,
        );
      }
      const moves = await SectionMove.find({
        ...where,
        updatedAt: { $gte: new Date(Date.now() - 30 * 86400000) },
      })
        .select("section from status effective updatedAt programCode")
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean();
      for (const m of moves)
        add(
          { ...m, start: m.status },
          "Transfer",
          personal ? "/profile" : head ? "/enrollments" : "/attendance",
          "Section transfer · " + m.status,
          new Date(+m.updatedAt + 19800000).toISOString().slice(0, 10),
          m.from +
            " → " +
            (m.programCode ? m.programCode + " · " : "") +
            m.section +
            " · Effective date " +
            m.effective +
            " IST",
          true,
        );
    }
    const notices = await Notice.find({
      ...(await noticesFor(user)),
      author: { $ne: student },
      createdAt: { $gte: new Date(Date.now() - 30 * 86400000) },
    })
      .select("title body important createdAt")
      .lean();
    for (const n of notices)
      add(
        n,
        "Notice",
        "/notices",
        n.title,
        new Date(+n.createdAt + 19800000).toISOString().slice(0, 10),
        n.body,
        !!n.important,
      );
  }
  function scheduled(r, kind, path) {
    if (Date.parse(r.date + "T" + r.start + ":00+05:30") > Date.now())
      add(r, kind, path, r.title || r.name, r.date, "Starts at " + r.start + " IST");
  }
  if (user.role === "student") {
    if (enabled("campus"))
      for (const book of await readyBooks(student))
        add(
          book,
          "Campus",
          "/campus?view=loans",
          book.snapshot.name,
          new Date(+book.createdAt + 19800000).toISOString().slice(0, 10),
          "A copy is available. Visit the library to confirm issue.",
          true,
        );
    if (enabled("careers"))
      for (const a of await Application.find({ student, status: { $in: ["Interview", "Offered"] } })
        .select("status history opening")
        .populate("opening", "title")
        .lean()) {
        const last = a.history.at(-1);
        const title = a.opening.title;
        if (a.status === "Offered")
          add(
            a,
            "Offer",
            "/careers?view=applications",
            title,
            new Date(+last.at + 19800000).toISOString().slice(0, 10),
            "Review your offer in Applications",
            true,
          );
        else if (last.date >= day && last.date <= upcoming.$lte) {
          const slot = { _id: a._id, title, date: last.date, start: last.start };
          if (last.start) scheduled(slot, "Interview", "/careers?view=applications");
          else
            add(
              slot,
              "Interview",
              "/careers?view=applications",
              title,
              last.date,
              "See Applications for interview details",
            );
        }
      }
    const work = await Assignment.find({
      "exemptions.student": { $ne: student },
      course: { $in: await courseIds(user) },
      due: upcoming,
    })
      .select("title due")
      .lean();
    const done = new Set(
      (
        await Submission.distinct("assignment", {
          student,
          revision: { $ne: true },
          assignment: { $in: work.map((w) => w._id) },
        })
      ).map(String),
    );
    for (const w of work)
      if (!done.has(String(w._id)))
        add(w, "Assignment", "/assignments", w.title, w.due, "Submission due");
    for (const f of await Invoice.find({ student, due }).select("amount aid paid title due").lean())
      if (f.amount > f.paid + (f.aid || 0))
        add(f, "Fees", "/fees", f.title, f.due, f.due < day ? "Payment overdue" : "Payment due");
    if (enabled("campus"))
      for (const a of await Allocation.find({ student, status: "Active", due })
        .select("snapshot.name kind due")
        .lean())
        add(
          a,
          "Campus",
          a.kind === "Library" ? "/campus?view=loans" : "/campus?view=activity&kind=" + a.kind,
          a.snapshot.name,
          a.due,
          a.kind + (a.due < day ? " overdue" : " due"),
        );
    for (const e of await scheduledExams({
      "candidates.student": student,
      phase: "Scheduled",
      date: upcoming,
    }))
      scheduled(e, "Exam", "/exams");
  }
  if (user.role === "faculty")
    for (const e of await scheduledExams({ invigilator: student, date: upcoming })) {
      scheduled(
        { ...e, title: "Invigilation · " + e.title + " · " + e.room },
        "Exam",
        "/exams?view=duties",
      );
    }
  if (user.role !== "parent")
    for (const e of await Event.find({ attendees: student, status: "Scheduled", date: upcoming })
      .select("name date start")
      .lean())
      scheduled(e, "Event", "/institution");
  const read = new Set(
    await InboxRead.distinct("key", {
      user: student,
      key: { $in: rows.map((r) => r._id) },
      expires: { $gt: new Date() },
    }),
  );
  return rows.map((r) => ({ ...r, read: read.has(r._id) }));
}
