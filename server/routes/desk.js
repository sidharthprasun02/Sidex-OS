import { Limit } from "../models/TeachingLimit.js";
import { tenantModel } from "../config/tenant.js";
import { working } from "../config/rules.js";
import { Router } from "express";
import mongoose from "mongoose";
import { randomBytes, createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { User } from "../models/User.js";
import { portrait } from "../utils/png.js";
import { identityFor, availableEvent } from "../services/identity.js";
import { Allocation } from "../models/Campus.js";
import { enabled } from "../config/tenant.js";
import { Enrollment, Course, StudentIdentity } from "../models/Academic.js";
import { Slot } from "../models/Teaching.js";
import { checkPermission, rowScope } from "../middleware/auth.js";
import { can } from "../config/permissions.js";
import { id } from "../config/academicValidation.js";
import { fail, ok, validate } from "../utils/http.js";
import { mutate, scope, target } from "../services/registrar.js";
import { pageOf, writeRegister } from "../services/teaching.js";

const ref = (name) => ({ type: mongoose.Schema.Types.ObjectId, ref: name, required: true });
function model(name, fields, index, collection) {
  const schema = new mongoose.Schema(fields, { timestamps: true, strict: "throw" });
  schema.index(index);
  return tenantModel(name, schema, collection);
}
const Leave = model(
  "Leave",
  {
    student: ref("User"),
    department: ref("Department"),
    start: { type: String, required: true },
    end: { type: String, required: true },
    reason: { type: String, required: true, maxlength: 300 },
    status: { type: String, enum: ["Pending", "Approved", "Declined"], default: "Pending" },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    note: String,
  },
  { department: 1, status: 1, start: 1 },
  "erp_leave",
);

const Ticket = model(
  "ScanTicket",
  {
    purpose: String,
    event: mongoose.Schema.Types.ObjectId,
    enrollment: mongoose.Schema.Types.ObjectId,
    digest: { type: String, unique: true, required: true },
    owner: ref("User"),
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course" },
    period: Number,
    starts: Date,
    sessionId: mongoose.Schema.Types.ObjectId,
    date: String,
    expires: { type: Date, expires: 0 },
  },
  { owner: 1, course: 1 },
  "campus_scan_tickets",
);
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const permit = (action) => checkPermission("desk", action);
const body = (fields) => validate(z.strictObject(fields));
const query = z.strictObject({
  report: z.literal("all").optional(),
  size: z.coerce.number().int().min(1).max(50).default(10),
  sort: z.enum(["name", "start", "minutes"]).optional(),
  view: z.enum(["leave", "load", "courses"]),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  q: z.string().trim().max(80).default(""),
  filter: z.enum(["", "Pending", "Approved", "Declined", "Over", "Within"]).default(""),
  order: z.enum(["asc", "desc"]).default("asc"),
});
const own = (user) => (user.role === "student" ? { student: user._id } : rowScope(user, "desk"));
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
async function workload(user) {
  const faculty = await User.find({
    role: "faculty",
    active: true,
    ...(user.role === "faculty" ? { _id: user._id } : rowScope(user, "desk")),
  })
    .select("name")
    .lean();
  const ids = faculty.map((f) => f._id);
  const courses = await Course.find({ ...(await scope(user, "courses")), faculty: { $in: ids } })
    .select("code faculty section")
    .lean();
  const slots = await Slot.find({ course: { $in: courses.map((c) => c._id) } })
    .select("course start end")
    .lean();
  const limits = await Limit.find({ faculty: { $in: ids } }).lean();
  const map = new Map(
    faculty.map((f) => [String(f._id), { ...f, classes: [], minutes: 0, periods: 0, hours: 18 }]),
  );
  for (const l of limits) map.get(String(l.faculty)).hours = l.hours;
  const byCourse = new Map();
  for (const c of courses) {
    const row = map.get(String(c.faculty));
    row.classes.push(c.code + " · " + c.section);
    byCourse.set(String(c._id), row);
  }
  for (const s of slots) {
    const row = byCourse.get(String(s.course));
    row.periods++;
    row.minutes += minutes(s.end) - minutes(s.start);
  }
  return [...map.values()].map((r) => ({
    ...r,
    status: r.minutes > r.hours * 60 ? "Over" : "Within",
  }));
}
async function list(user, p) {
  let rows, sort;
  if (p.view === "leave") {
    rows = (
      await Leave.find(own(user))
        .select(p.report ? "start end status student" : "")
        .populate(p.report ? "student" : "student reviewer", "name")
        .lean()
    ).map((r) => ({
      ...r,
      name: r.student?.name || "Former student",
    }));
    sort = "start";
  } else if (p.view === "load") {
    rows = await workload(user);
    sort = "minutes";
  } else {
    rows = (
      await Course.find(await scope(user, "courses"))
        .select("code name section batch semester")
        .lean()
    ).map((r) => ({
      ...r,
      name: [r.code, r.name, r.batch, "Sem " + r.semester, r.section].join(" · "),
    }));
    sort = "name";
  }
  rows = rows.filter(
    (r) =>
      (!p.filter || r.status === p.filter) &&
      [r.name, r.start, r.end, ...(r.classes || [])]
        .join(" ")
        .toLowerCase()
        .includes(p.q.toLowerCase()),
  );
  const counts = {};
  if (p.report && rows.length > 5000) fail(400, "Narrow your filters to 5,000 records or fewer.");
  for (const r of rows) if (r.status) counts[r.status] = (counts[r.status] || 0) + 1;
  return {
    ...pageOf(rows, { ...p, sort: p.sort || sort, ...(p.report ? { page: 1, size: 5000 } : {}) }),
    counts,
    minutes: rows.reduce((a, r) => a + (r.minutes || 0), 0),
  };
}
async function enrollment(student) {
  const e = await Enrollment.findOne({ student }).populate("program", "name");
  if (!e) fail(404, "No current enrollment.");
  return e;
}
const token = z.string().regex(/^[\w-]{32}$/);
export async function libraryScan(token, staff) {
  const t = await Ticket.findOneAndDelete({
    purpose: "Library",
    course: null,
    digest: digest(token),
    expires: { $gt: new Date() },
    date: today(),
  });
  if (!t) fail(409, "Use a fresh library code.");
  const identity = await inspect(t, staff);
  return { student: t.owner, erp: identity.erpNumber, name: identity.name };
}
async function inspect(ticket, staff) {
  const actor = await User.findOne({
    _id: ticket.owner,
    role: "student",
    active: true,
    mustChangePassword: false,
  });
  if (!actor) fail(404, "Account unavailable.");
  if (
    ["hod", "faculty"].includes(staff.role) &&
    (!staff.department || !staff.department.equals(actor.department))
  )
    fail(403, "Outside your department.");
  if (ticket.purpose !== "ID" && !can(staff.role, "desk", "identity"))
    fail(403, "Office verification required.");
  if (
    !ticket.enrollment ||
    !(await Enrollment.exists({ _id: ticket.enrollment, student: actor._id }))
  )
    fail(409, "Enrollment changed. Generate a new code.");
  const record = await identityFor(actor, true);
  record.purpose = ticket.purpose;
  if (ticket.purpose === "Library") {
    if (!enabled("campus")) fail(403, "Campus services unavailable.");
    record.loans = await Allocation.countDocuments({
      student: actor._id,
      kind: "Library",
      status: "Active",
    });
  }
  if (ticket.purpose === "Event") {
    const event = await availableEvent(ticket.event, actor._id);
    record.event = event.name + " · " + event.date + " " + event.start;
  }
  return record;
}
async function issue(user, data) {
  if (data.course) {
    if (!working(today())) fail(400, "Check-in is unavailable on non-working days.");
    const sessionId = new mongoose.Types.ObjectId(),
      start = Date.now(),
      date = today();
    const slots = Array.from({ length: 4 }, (_, i) => ({
      token: randomBytes(24).toString("base64url"),
      starts: new Date(start + i * 30000),
      expires: new Date(start + (i + 1) * 30000),
    }));
    await Ticket.insertMany(
      slots.map(({ token, starts, expires }) => ({
        ...data,
        sessionId,
        date,
        starts,
        expires,
        owner: user._id,
        digest: digest(token),
      })),
    );
    return { ...slots[0], slots, sessionId, date, ...data };
  }
  const token = randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + 120000);
  await Ticket.create({ ...data, owner: user._id, digest: digest(token), expires, date: today() });
  return { token, expires };
}
export function desk() {
  const router = Router();
  router.use(permit("read"));
  router.get(
    "/",
    (req, res, next) => {
      const p = query.safeParse(req.query);
      if (!p.success) fail(400, "Invalid filters.");
      if (p.data.report && (p.data.view === "courses" || !can(req.user.role, "desk", "review")))
        fail(403, "Management reports only.");
      req.filters = p.data;
      return permit(
        {
          load: "report",
          courses: "issue",
          leave: req.user.role === "student" ? "apply" : "review",
        }[p.data.view],
      )(req, res, next);
    },
    async (req, res) => ok(res, await list(req.user, req.filters)),
  );
  router.post(
    "/leave",
    permit("apply"),
    body({ start: z.iso.date(), end: z.iso.date(), reason: z.string().trim().min(5).max(300) }),
    async (req, res) => {
      const { start, end } = req.body;
      if (start < today() || end < start || Date.parse(end) - Date.parse(start) > 30 * 86400000)
        fail(400, "Choose up to 31 days starting today or later.");
      ok(
        res,
        await mutate(async () => {
          const student = req.user._id;
          const e = await enrollment(student);
          if (
            await Leave.exists({
              student,
              status: { $ne: "Declined" },
              start: { $lte: end },
              end: { $gte: start },
            })
          )
            fail(409, "These dates overlap another request.");
          return Leave.create({ ...req.body, student, department: e.department });
        }),
        201,
      );
    },
  );
  router.patch(
    "/leave/:id/review",
    permit("review"),
    body({ status: z.enum(["Approved", "Declined"]), note: z.string().trim().max(180) }),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid request.");
      ok(
        res,
        await mutate(async () => {
          const row = await Leave.findOneAndUpdate(
            { _id: req.params.id, ...own(req.user), status: "Pending" },
            { $set: { ...req.body, reviewer: req.user._id } },
            { returnDocument: "after" },
          );
          if (!row) fail(409, "Request is unavailable or already reviewed.");
          return row;
        }),
      );
    },
  );
  router.post(
    "/capacity",
    permit("capacity"),
    body({ faculty: id, hours: z.number().int().min(1).max(60) }),
    async (req, res) => {
      ok(
        res,
        await mutate(async () => {
          const { faculty, hours } = req.body;
          if (
            !(await User.exists({
              _id: faculty,
              role: "faculty",
              active: true,
              ...rowScope(req.user, "desk"),
            }))
          )
            fail(404, "Faculty member unavailable.");
          return Limit.findOneAndUpdate(
            { faculty },
            { $set: { hours } },
            { upsert: true, returnDocument: "after" },
          );
        }),
      );
    },
  );
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 30,
      keyGenerator: (req) => String(req.user._id),
      message: { success: false, error: { message: "Try scanning again in one minute." } },
    }),
  );
  router.get("/print", permit("card"), async (req, res) => {
    const record = await identityFor(req.user, true);
    const enrollment = await Enrollment.findOne({ student: req.user._id });
    const issued = await StudentIdentity.findOne({
      student: req.user._id,
      enrollment: enrollment?._id,
      revoked: false,
    });
    if (!issued?.serial || !record.erpNumber)
      fail(409, "Ask the office to issue a printable ID first.");
    ok(res, { ...record, serial: issued.serial });
  });
  router.post(
    "/printed",
    permit("identity"),
    body({
      serial: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[0-9A-F]{24}$/),
    }),
    async (req, res) => {
      req.identityAction = "verify-print";
      const result = await mutate(async () => {
        const issued = await StudentIdentity.findOne({ serial: req.body.serial, revoked: false });
        const user =
          issued && (await User.findOne({ _id: issued.student, active: true, role: "student" }));
        if (!user || !(await Enrollment.exists({ _id: issued.enrollment, student: user._id })))
          fail(404, "Card unavailable or superseded.");
        return { id: user.id, record: await identityFor(user, true) };
      });
      ok(res, result.record);
    },
  );
  router.patch(
    "/identity",
    permit("identity"),
    body({
      email: z.email().toLowerCase(),
      roll: z.string().trim().min(1).max(20).toUpperCase(),
      start: z.iso.date(),
      end: z.iso.date(),
      photo: portrait.optional(),
      revoked: z.boolean(),
    }),
    async (req, res) => {
      const { email, roll, start, end, photo, revoked } = req.body;
      req.identityAction = revoked ? "revoke-id" : "issue-id";
      if (start > end) fail(400, "Check the validity dates.");
      const result = await mutate(async () => {
        const student = await User.findOne({ email, role: "student" });
        const e = student && (await Enrollment.findOne({ student: student._id, rollNumber: roll }));
        if (!e) fail(404, "Email and enrollment number must match a current student.");
        const current = await StudentIdentity.findOne({ student: student._id });
        await StudentIdentity.findOneAndUpdate(
          { student: student._id },
          {
            $set: {
              enrollment: e._id,
              serial: randomBytes(12).toString("hex").toUpperCase(),
              start,
              end,
              revoked,
              photo: photo ?? (current?.enrollment.equals(e._id) ? current.photo : ""),
              updatedBy: req.user._id,
            },
          },
          { upsert: true, runValidators: true },
        );
        await Ticket.deleteMany({ owner: student._id, course: null });
        return { id: student.id };
      });
      ok(res, result);
    },
  );
  router.post(
    "/card",
    permit("card"),
    body({
      purpose: z.enum(["ID", "Library", "Entry", "Event"]).default("ID"),
      event: id.optional(),
    }),
    async (req, res) => {
      const { purpose, event } = req.body;
      if ((purpose === "Event") !== !!event)
        fail(400, "Select an event for event registration only.");
      if (event) await availableEvent(event, req.user._id);
      if (purpose === "Library" && !enabled("campus")) fail(403, "Campus services unavailable.");
      const record = await identityFor(req.user, true);
      const e = await enrollment(req.user._id);
      ok(res, {
        ...record,
        purpose,
        ...(await issue(req.user, { purpose, event, enrollment: e._id })),
      });
    },
  );
  for (const purpose of ["Entry", "Event"]) {
    router.post(
      "/identity/" + purpose.toLowerCase(),
      permit("identity"),
      body({ token }),
      async (req, res) => {
        req.identityAction = purpose === "Entry" ? "campus-entry" : "event-registration";
        const result = await mutate(async () => {
          const t = await Ticket.findOneAndDelete({
            purpose,
            course: null,
            digest: digest(req.body.token),
            expires: { $gt: new Date() },
            date: today(),
          });
          if (!t) fail(409, "Wrong, expired or already used code.");
          await inspect(t, req.user);
          if (purpose === "Event") {
            const event = await availableEvent(t.event, t.owner);
            event.attendees.push(t.owner);
            await event.save();
          }
          return { id: String(t.owner) };
        });
        ok(res, { confirmed: !!result.id });
      },
    );
  }
  router.post(
    "/issue",
    permit("issue"),
    body({ course: id, period: z.number().int().min(1).max(16) }),
    async (req, res) => {
      await target("courses", req.body.course, req.user);
      ok(res, await issue(req.user, req.body));
    },
  );
  router.post("/close", permit("issue"), body({ sessionId: id }), async (req, res) => {
    await Ticket.deleteMany({ owner: req.user._id, sessionId: req.body.sessionId });
    ok(res, { closed: true });
  });
  for (const action of ["verify", "checkin"])
    router.post(
      "/" + action,
      permit(action),
      body({ token: z.string().regex(/^[\w-]{32}$/) }),
      async (req, res) => {
        const now = new Date();
        const t = await Ticket.findOne({
          ...(action === "checkin" ? { starts: { $lte: now } } : {}),
          digest: digest(req.body.token),
          expires: { $gt: now },
          date: today(),
        });
        if (!t || !!t.course !== (action === "checkin"))
          fail(400, "Wrong or expired code. Request a new one.");
        if (action === "verify") return ok(res, await inspect(t, req.user));
        const actor = await User.findOne({ _id: t.owner, active: true, mustChangePassword: false });
        if (!actor) fail(404, "Account unavailable.");
        req.auditCourse = String(t.course);
        if (!["faculty", "super_admin"].includes(actor.role)) fail(403, "Issuer unavailable.");
        ok(
          res,
          await writeRegister(actor, "attendance", {
            course: String(t.course),
            date: t.date,
            period: t.period,
            rows: [{ student: req.user.id, status: "Present", version: null }],
          }),
        );
      },
    );
  return router;
}
