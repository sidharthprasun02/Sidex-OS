import { ownedRows, enrollments } from "./studentReads.js";
import { Course } from "../models/Academic.js";
import { Assignment, Submission, Invoice, Notice, Audit } from "../models/Operations.js";
import { User } from "../models/User.js";
import { scope, target } from "./registrar.js";
import { fail } from "../utils/http.js";
export const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export const courseIds = async (user) => Course.distinct("_id", await scope(user, "courses"));
export const feeScope = (user) => (user.role === "student" ? { student: user._id } : {});
export async function noticesFor(user, currentIds, profile) {
  const valid = { expires: { $not: { $lt: today() } } };
  if (["admin", "super_admin"].includes(user.role)) return valid;
  const student = user.role === "student";
  const enrollment = student && profile === undefined ? await enrollments(user._id) : profile;
  return {
    ...valid,
    $or: [
      { author: user._id },
      {
        role: { $in: [null, user.role] },
        department: { $in: [null, user.department || null] },
        batch: { $in: [null, enrollment?.batch || null] },
        course: { $in: student ? [null, ...(currentIds ?? (await courseIds(user)))] : [null] },
      },
    ],
  };
}
export async function assignmentFor(user, id) {
  const row = await Assignment.findById(id);
  if (!row) fail(404, "Assignment unavailable.");
  await target("courses", String(row.course), user);
  return row;
}
const models = {
  fees: Invoice,
  notices: Notice,
  audit: Audit,
  assignments: Assignment,
  submissions: Submission,
};
const textFields = {
  fees: ["title", "payments.reference", "cheques.reference", "requests.detail"],
  notices: ["title", "body"],
  audit: ["name", "action", "resource", "target"],
  assignments: ["title"],
  submissions: ["body"],
};
export const statuses = [
  "Paid",
  "Pending",
  "Overdue",
  "Transfers",
  "Scholarships",
  "Reversals",
  "Pending cheques",
];
export const status = (row) =>
  row.paid + (row.aid || 0) === row.amount ? "Paid" : row.due < today() ? "Overdue" : "Pending";
const bills = ownedRows(Invoice);
export async function list(user, key, { q, page, size, filter, sort, order, assignment }) {
  const Model = models[key],
    where = {};
  if (key === "assignments") where.course = { $in: await courseIds(user) };
  if (key === "submissions") {
    await assignmentFor(user, assignment);
    where.assignment = assignment;
    if (user.role === "student") where.student = user._id;
  }
  if (key === "notices") Object.assign(where, await noticesFor(user));
  if (key === "fees") Object.assign(where, feeScope(user));
  if (filter) {
    if (key === "fees" && filter === "Pending cheques") where["cheques.state"] = "Pending";
    else if (key === "fees" && filter === "Reversals") {
      if (user.role === "student") fail(403, "Office review only.");
      where["reversals.status"] = "Pending";
    } else if (key === "fees" && ["Transfers", "Scholarships"].includes(filter)) {
      where.requests = {
        $elemMatch: {
          kind: filter === "Transfers" ? "Transfer" : "Scholarship",
          status: "Pending",
        },
      };
    } else if (key === "fees") {
      const settled = { $add: ["$paid", { $ifNull: ["$aid", 0] }] };
      where.$expr =
        filter === "Paid" ? { $eq: ["$amount", settled] } : { $lt: [settled, "$amount"] };
      if (filter !== "Paid")
        where.due = filter === "Overdue" ? { $lt: today() } : { $gte: today() };
    }
    if (key === "audit") where.resource = filter;
    if (key === "assignments") {
      const day = today();
      const started = [{ opens: null }, { opens: { $lte: day } }];
      if (filter === "Open") {
        where.$or = started;
        where.$and = [{ $or: [{ due: { $gte: day } }, { allowLate: true }] }];
      } else if (filter === "Closed") {
        where.due = { $lt: day };
        where.allowLate = { $ne: true };
      } else if (filter === "Upcoming") {
        where.opens = { $gt: day };
        if (user.role === "student") where["exemptions.student"] = { $ne: user._id };
      } else {
        if (user.role !== "student") fail(403, "Personal assignment filter.");
        if (filter === "Exempted") where["exemptions.student"] = user._id;
        else {
          where["exemptions.student"] = { $ne: user._id };
          const state = {
            Submitted: { score: null, revision: { $ne: true }, late: { $ne: true } },
            "Late submitted": { score: null, revision: { $ne: true }, late: true },
            Evaluated: { score: { $ne: null } },
            "Resubmission required": { revision: true },
          }[filter];
          const ids = await Submission.distinct("assignment", { student: user._id, ...state });
          if (state) where._id = { $in: ids };
          else {
            where._id = { $nin: ids };
            where.$or = started;
            where.due = filter === "Overdue" ? { $lt: day } : { $gte: day };
          }
        }
      }
    }
    if (key === "submissions") {
      if (filter === "Re-evaluation requested") where.request = { $exists: true };
      else if (filter === "Resubmission required") where.revision = true;
      else if (filter === "Late submitted") where.late = true;
      else {
        where.score = { $exists: filter === "Reviewed" };
        where.revision = { $ne: true };
      }
    }
    if (key === "notices" && filter === "Important") where.important = true;
    else if (key === "notices") where.course = { $exists: filter === "Course" };
  }
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const options = textFields[key].map((k) => ({ [k]: pattern }));
    if (["fees", "submissions"].includes(key))
      options.push({
        student: {
          $in: await User.distinct("_id", {
            role: "student",
            $or: [{ name: pattern }, { email: pattern }],
          }),
        },
      });
    where.$and = [...(where.$and || []), { $or: options }];
  }
  const direction = order === "asc" ? 1 : -1;
  let items, total;
  if (
    key === "fees" &&
    user.role === "student" &&
    !filter &&
    !q &&
    page === 1 &&
    sort === "createdAt" &&
    size <= 20
  ) {
    const rows = await bills(user._id, [
      { $sort: { createdAt: direction, _id: direction } },
      { $limit: size + 1 },
    ]);
    total = rows.length > size ? await Model.countDocuments(where) : rows.length;
    items = rows.slice(0, size).map((row) => ({
      ...row,
      payments: row.payments.map((p) => ({ ...p })),
      student: { _id: user._id, name: user.name, email: user.email },
      cheques: row.cheques?.map((c) => ({ ...c })),
    }));
  } else {
    const cursor = Model.find(where)
      .sort({ ...(key === "notices" ? { important: -1 } : {}), [sort]: direction, _id: direction })
      .skip((page - 1) * size)
      .limit(size);
    if (key === "submissions") cursor.select("-history");
    if (key === "assignments" && user.role !== "student")
      cursor.populate("exemptions.student", "name email");
    if (["fees", "submissions"].includes(key)) cursor.populate("student", "name email");
    if (["assignments", "notices"].includes(key))
      cursor.populate("course", "code name section batch semester").populate("author", "name");
    if (key === "notices") cursor.populate("department", "name");
    [items, total] = await Promise.all([cursor.lean(), Model.countDocuments(where)]);
  }
  if (key === "fees")
    for (const r of items) {
      r.status = status(r);
      if (user.role === "student") {
        r.reversals = (r.reversals || [])
          .filter((x) => x.status === "Approved")
          .map(({ payment, amount, status, reviewedAt, kind, refundReference }) => ({
            kind,
            refundReference,
            payment,
            amount,
            status,
            reviewedAt,
          }));
        for (const c of r.cheques || []) {
          delete c.receivedBy;
          delete c.reviewer;
          delete c.note;
        }
        for (const p of r.payments) delete p.receivedBy;
      } else for (const x of r.reversals || []) x.own = String(x.requestedBy) === String(user._id);
    }
  if (key === "assignments") {
    const match = { assignment: { $in: items.map((r) => r._id) } };
    if (user.role === "student") {
      match.student = user._id;
      const work = await Submission.find(match)
        .select("assignment revision score late request")
        .lean();
      for (const row of items) {
        const w = work.find((x) => String(x.assignment) === String(row._id));
        row.exemption = row.exemptions?.find((x) => String(x.student) === String(user._id))?.reason;
        delete row.exemptions;
        row.status = row.exemption
          ? "Exempted"
          : w?.revision
            ? "Resubmission required"
            : w?.score != null
              ? "Evaluated"
              : w?.late
                ? "Late submitted"
                : w
                  ? "Submitted"
                  : row.opens > today()
                    ? "Upcoming"
                    : row.due < today()
                      ? "Overdue"
                      : "Pending";
        row.recheck = !!w?.request;
      }
    }
    const counts = await Submission.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$assignment",
          count: { $sum: 1 },
          rechecks: { $sum: { $cond: [{ $ifNull: ["$request", false] }, 1, 0] } },
          reviewed: { $sum: { $cond: [{ $isNumber: "$score" }, 1, 0] } },
        },
      },
    ]);
    const byAssignment = new Map(counts.map((x) => [String(x._id), x]));
    for (const row of items) {
      const c = byAssignment.get(String(row._id));
      row.submitted = c?.count || 0;
      row.rechecks = c?.rechecks || 0;
      row.reviewed = c?.reviewed || 0;
    }
  }
  return { items, total, page, size };
}
