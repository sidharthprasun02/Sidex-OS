import { clubs } from "./clubs.js";
import { Router } from "express";
import { z } from "zod";
import { Pay, StaffLeave, Asset, Event, Alumni } from "../models/Institution.js";
import { User } from "../models/User.js";
import { checkPermission } from "../middleware/auth.js";
import { id } from "../config/academicValidation.js";
import { mutate } from "../services/registrar.js";
import {
  employee,
  reviewScope,
  list,
  summary,
  eventStarted,
  views,
} from "../services/institution.js";
import { today } from "../services/operations.js";
import { ok, fail, validate } from "../utils/http.js";
export const institution = Router();
const permit = (key) => checkPermission("institution", key);
institution.use(permit("read"), clubs);
institution.get("/events/:id/roster", permit("organize"), async (req, res) => {
  if (!id.safeParse(req.params.id).success) fail(400, "Invalid event.");
  const event = await Event.findById(req.params.id)
    .select("attendees")
    .populate("attendees", "name email")
    .lean();
  if (!event) fail(404, "Event unavailable.");
  ok(
    res,
    event.attendees.map(({ name, email }) => ({ name, email })),
  );
});
const line = (n, min = 2) => z.string().trim().min(min).max(n);
const email = z.email().max(254).toLowerCase();
const cash = z.number().int().min(0).max(1000000000);
const version = z.number().int().nonnegative();
const future = z.iso.date().refine((d) => d >= today(), "Choose today or later.");
const filters = z.strictObject({
  view: z.enum(Object.keys(views)),
  q: z.string().trim().max(80).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(10),
  filter: z
    .string()
    .regex(/^[a-zA-Z]{1,20}$/)
    .optional(),
  sort: z
    .enum(["name", "createdAt", "date", "start", "month", "year", "tag", "status"])
    .default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
});
institution.get(
  "/",
  (req, res, next) => {
    const p = filters.safeParse(req.query);
    if (!p.success) fail(400, "Invalid filters.");
    req.options = p.data;
    return permit(views[p.data.view][1])(req, res, next);
  },
  async (req, res) => ok(res, await list(req.user, req.options)),
);
institution.get("/report", permit("report"), async (req, res) => ok(res, await summary(req.user)));
function create(path, action, fields, handler) {
  institution.post(
    "/" + path,
    permit(action),
    validate(z.strictObject(fields)),
    async (req, res) => {
      const row = await mutate(() => handler(req.user, req.body));
      ok(res, { id: row.id }, 201);
    },
  );
}
function change(path, verb, action, Model, fields, handler) {
  institution.patch(
    "/" + path + "/:id/" + verb,
    permit(action),
    validate(z.strictObject({ version, ...fields })),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid record.");
      const result = await mutate(async () => {
        const row = await Model.findById(req.params.id);
        if (!row) fail(404, "Record unavailable.");
        await handler(req.user, row, req.body);
        if (row.__v !== req.body.version) fail(409, "Record changed. Refresh and try again.");
        await row.save();
        return { id: row.id };
      });
      ok(res, result);
    },
  );
}
function state(row, ...allowed) {
  if (!allowed.includes(row.status)) fail(409, "This action is no longer available.");
}
const salary = { basic: cash.min(1), allowance: cash, deduction: cash };
function amounts({ basic, allowance, deduction }) {
  const net = basic + allowance - deduction;
  if (net < 0) fail(400, "Deductions exceed gross pay.");
  return { basic, allowance, deduction, net };
}
create(
  "payroll",
  "payroll",
  { email, month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/), ...salary },
  async (user, data) => {
    const e = await employee(data.email);
    return Pay.create({
      employee: e._id,
      name: e.name,
      prepared: user._id,
      month: data.month,
      ...amounts(data),
    });
  },
);
change("payroll", "edit", "payroll", Pay, salary, (u, r, data) => {
  state(r, "Draft");
  r.set({ ...amounts(data), prepared: u._id });
});
change("payroll", "release", "release", Pay, {}, async (u, r) => {
  state(r, "Draft");
  if (r.employee.equals(u._id)) fail(403, "Another super admin must release your payslip.");
  if (!(await User.exists({ _id: r.employee, active: true }))) fail(409, "Employee is inactive.");
  r.status = "Released";
  r.released = u._id;
});
change("payroll", "paid", "payroll", Pay, { reference: line(60, 3) }, (u, r, data) => {
  state(r, "Released");
  if (r.employee.equals(u._id)) fail(403, "Another payroll officer must confirm your payment.");
  r.status = "Paid";
  r.paid = today();
  r.reference = data.reference;
});
create("leave", "leave", { start: future, end: future, reason: line(240, 5) }, async (u, data) => {
  if (data.start > data.end) fail(400, "End date precedes start date.");
  if (
    await StaffLeave.exists({
      employee: u._id,
      status: { $in: ["Pending", "Approved"] },
      start: { $lte: data.end },
      end: { $gte: data.start },
    })
  )
    fail(409, "Dates overlap an existing request.");
  return StaffLeave.create({ ...data, employee: u._id, name: u.name });
});
change("leave", "cancel", "leave", StaffLeave, {}, (u, r) => {
  if (!r.employee.equals(u._id)) fail(403, "Only the requester may cancel.");
  state(r, "Pending");
  r.status = "Cancelled";
});
change(
  "leave",
  "decide",
  "review",
  StaffLeave,
  { status: z.enum(["Approved", "Declined"]), decision: line(240) },
  async (u, r, data) => {
    if (!(await User.exists({ $and: [{ _id: r.employee }, reviewScope(u)] })))
      fail(403, "Outside your review scope.");
    state(r, "Pending");
    r.set({ status: data.status, decision: data.decision, reviewer: u._id });
  },
);
create(
  "assets",
  "assets",
  { tag: line(40).toUpperCase(), name: line(100), location: line(100), cost: cash },
  (u, data) => Asset.create(data),
);
change("assets", "assign", "assets", Asset, { email }, async (u, r, data) => {
  state(r, "Available");
  r.holder = (await employee(data.email))._id;
  r.assigned = today();
  r.status = "Assigned";
});
change("assets", "return", "assets", Asset, {}, (u, r) => {
  state(r, "Assigned");
  r.holder = undefined;
  r.assigned = undefined;
  r.status = "Available";
});
change("assets", "service", "assets", Asset, {}, (u, r) => {
  state(r, "Available", "Maintenance");
  r.status = r.status === "Available" ? "Maintenance" : "Available";
});
change("assets", "retire", "assets", Asset, {}, (u, r) => {
  state(r, "Available", "Maintenance");
  r.status = "Retired";
});
create(
  "events",
  "organize",
  {
    name: line(120),
    venue: line(100).transform((v) => v.replace(/\s+/g, " ").toUpperCase()),
    date: future,
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    capacity: z.number().int().min(1).max(5000),
  },
  async (u, data) => {
    if (eventStarted(data)) fail(400, "Choose a future time in IST.");
    if (
      await Event.exists({
        venue: data.venue,
        date: data.date,
        start: data.start,
        status: "Scheduled",
      })
    )
      fail(409, "Venue already booked at this start time.");
    return Event.create({ ...data, organizer: u._id });
  },
);
change("events", "cancel", "organize", Event, {}, (u, r) => {
  state(r, "Scheduled");
  if (eventStarted(r)) fail(409, "Event already started.");
  r.status = "Cancelled";
});
for (const verb of ["join", "withdraw"])
  change("events", verb, "events", Event, {}, (u, r) => {
    state(r, "Scheduled");
    if (eventStarted(r)) fail(409, "Registration closed.");
    const joined = r.attendees.some((a) => a.equals(u._id));
    if (verb === "join") {
      if (joined || r.attendees.length >= r.capacity) fail(409, "Already registered or full.");
      r.attendees.push(u._id);
    } else {
      if (!joined) fail(409, "No registration found.");
      r.attendees.pull(u._id);
    }
  });
create(
  "profile",
  "profile",
  {
    year: z
      .number()
      .int()
      .min(1900)
      .refine(
        (v) => v <= Number(today().slice(0, 4)),
        "Choose a graduation year through this year.",
      ),
    headline: line(120),
    bio: line(350, 10),
  },
  async (u, data) => {
    const row = await Alumni.findOne({ member: u._id });
    if (!row) return Alumni.create({ ...data, name: u.name, member: u._id });
    state(row, "Declined", "Hidden");
    row.set({ ...data, name: u.name, status: "Pending", reviewer: undefined });
    return row.save();
  },
);
change("profile", "hide", "profile", Alumni, {}, (u, r) => {
  if (!r.member.equals(u._id)) fail(403, "Only the owner may hide this profile.");
  state(r, "Published", "Pending");
  r.status = "Hidden";
});
change(
  "profile",
  "moderate",
  "moderate",
  Alumni,
  { status: z.enum(["Published", "Declined", "Hidden"]) },
  (u, r, data) => {
    state(r, data.status === "Hidden" ? "Published" : "Pending");
    r.status = data.status;
    r.reviewer = u._id;
  },
);
