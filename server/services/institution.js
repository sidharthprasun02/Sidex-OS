import { Pay, StaffLeave, Asset, Event, Alumni } from "../models/Institution.js";
import { Invoice } from "../models/Operations.js";
import { User } from "../models/User.js";
import { can } from "../config/permissions.js";
import { fail } from "../utils/http.js";
import { today } from "./operations.js";

export const staffRoles = ["faculty", "hod", "admin", "super_admin", "accountant"];
export async function employee(email) {
  const user = await User.findOne({ active: true, email, role: { $in: staffRoles } });
  if (!user) fail(404, "Choose an active employee.");
  return user;
}
export function reviewScope(actor) {
  const role = actor.role;
  if (role === "hod" && !actor.department) fail(403, "Department required.");
  return {
    _id: { $ne: actor._id },
    role: {
      $in: role === "hod" ? ["faculty"] : role === "admin" ? ["faculty", "hod"] : staffRoles,
    },
    ...(role === "hod" ? { department: actor.department } : {}),
  };
}
export const views = {
  payroll: [Pay, "payroll"],
  payslips: [Pay, "payslips"],
  leave: [StaffLeave, "leave"],
  review: [StaffLeave, "review"],
  assets: [Asset, "assets"],
  events: [Event, "events"],
  alumni: [Alumni, "alumni"],
  moderate: [Alumni, "moderate"],
  profile: [Alumni, "profile"],
};
export const eventStarted = (r) => Date.parse(r.date + "T" + r.start + ":00+05:30") <= Date.now();
export async function list(actor, p) {
  const [Model] = views[p.view];
  const where = {};
  if (p.view === "payslips")
    Object.assign(where, { employee: actor._id, status: { $in: ["Released", "Paid"] } });
  if (p.view === "leave") where.employee = actor._id;
  if (p.view === "review") where.employee = { $in: await User.distinct("_id", reviewScope(actor)) };
  if (p.view === "profile") where.member = actor._id;
  if (p.view === "alumni")
    Object.assign(where, {
      status: "Published",
      member: { $in: await User.distinct("_id", { active: true, role: "student" }) },
    });
  if (p.filter) where.$and = [{ status: p.filter }];
  if (p.q) {
    const re = new RegExp(p.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    where.$or = ["name", "month", "location", "tag", "venue", "headline", "date"]
      .filter((k) => Model.schema.path(k))
      .map((k) => ({ [k]: re }));
  }
  const query = Model.find(where)
    .sort({ [p.sort]: p.order === "desc" ? -1 : 1, _id: 1 })
    .skip((p.page - 1) * p.size)
    .limit(p.size);
  if (Model === Asset) query.populate("holder", "name email");
  if (p.view === "moderate") query.populate("member", "name email");
  if (p.view === "alumni") query.select("name year headline bio status");
  if (p.view === "payslips")
    query.select("name month basic allowance deduction net status paid reference");
  if (p.view === "payroll" || p.view === "review") query.populate("employee", "name email");
  const [items, total] = await Promise.all([query.lean(), Model.countDocuments(where)]);
  if (Model === Event)
    for (const r of items) {
      r.count = r.attendees.length;
      r.joined = r.attendees.some((id) => String(id) === actor.id);
      r.started = eventStarted(r);
      delete r.attendees;
    }
  return { items, total, page: p.page, size: p.size };
}
export async function summary(actor) {
  const [employees, students, fees, leave, assets, events, alumni] = await Promise.all([
    User.countDocuments({ active: true, role: { $in: staffRoles } }),
    User.countDocuments({ active: true, role: "student" }),
    Invoice.aggregate([
      {
        $group: {
          _id: null,
          billed: { $sum: "$amount" },
          collected: { $sum: "$paid" },
          aid: { $sum: "$aid" },
        },
      },
    ]),
    StaffLeave.countDocuments({ status: "Pending" }),
    Asset.aggregate([
      { $match: { status: { $ne: "Retired" } } },
      {
        $group: {
          _id: null,
          assets: { $sum: 1 },
          cost: { $sum: "$cost" },
          assigned: { $sum: { $cond: [{ $eq: ["$status", "Assigned"] }, 1, 0] } },
        },
      },
    ]),
    Event.aggregate([
      { $match: { status: "Scheduled", date: { $gte: today() } } },
      {
        $group: {
          _id: null,
          events: { $sum: 1 },
          registrations: { $sum: { $size: "$attendees" } },
        },
      },
    ]),
    Alumni.countDocuments({
      status: "Published",
      member: { $in: await User.distinct("_id", { active: true, role: "student" }) },
    }),
  ]);
  const stats = {
    employees,
    students,
    leave,
    alumni,
    billed: 0,
    collected: 0,
    aid: 0,
    assets: 0,
    cost: 0,
    assigned: 0,
    events: 0,
    registrations: 0,
    ...fees[0],
    ...assets[0],
    ...events[0],
  };
  delete stats._id;
  stats.outstanding = stats.billed - stats.collected - stats.aid;
  if (can(actor.role, "institution", "payroll")) {
    const totals = await Pay.aggregate([
      { $match: { status: "Paid", month: today().slice(0, 7) } },
      { $group: { _id: null, total: { $sum: "$net" } } },
    ]);
    stats.payroll = totals[0]?.total || 0;
  }
  return { stats, asOf: today() };
}
