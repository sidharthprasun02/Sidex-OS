import { Router } from "express";
import { z } from "zod";
import { id } from "../config/academicValidation.js";
import { Booking, Facility, Visit, Allocation } from "../models/Campus.js";
import { User } from "../models/User.js";
import { libraryScan } from "./desk.js";
import { checkPermission } from "../middleware/auth.js";
import { ok, fail, validate } from "../utils/http.js";
import { today } from "../services/operations.js";
import { mutate } from "../services/registrar.js";
import { manage, overlaps } from "../services/campus.js";
export const facilities = Router();
const office = checkPermission("campus", "manage");
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{1,32}$/);
const date = z.iso.date();
const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(80).default(""),
  order: z.enum(["asc", "desc"]).default("desc"),
};
const get = (path, fields, work) =>
  facilities.get("/campus/" + path, office, async (req, res) => {
    const result = z.strictObject({ ...paging, ...fields }).safeParse(req.query);
    if (!result.success) fail(400, "Check filters and dates.");
    ok(res, await work(result.data));
  });
const post = (path, fields, work) =>
  facilities.post("/campus/" + path, office, validate(z.strictObject(fields)), async (req, res) =>
    ok(res, await mutate(() => work(req.user, req.body))),
  );
get(
  "visits",
  {
    branch: code,
    date,
    filter: z.enum(["Inside", "Exited"]).optional(),
    sort: z.literal("createdAt").default("createdAt"),
  },
  async ({ branch, date, page, size, order, q, filter }) => {
    const where = {
      branch,
      ...(filter === "Inside" ? { open: true } : { date, ...(filter ? { open: false } : {}) }),
      ...(q ? { erp: q.toUpperCase() } : {}),
    };
    const items = await Visit.find(where)
      .sort({ createdAt: order === "asc" ? 1 : -1, _id: 1 })
      .skip((page - 1) * size)
      .limit(size)
      .populate("student", "name")
      .lean();
    const counts = await Visit.aggregate([
      { $match: { branch, date } },
      { $group: { _id: "$student", n: { $sum: 1 } } },
      { $group: { _id: null, unique: { $sum: 1 }, visits: { $sum: "$n" } } },
    ]);
    return {
      items,
      total: await Visit.countDocuments(where),
      page,
      size,
      inside: await Visit.countDocuments({ branch, open: true }),
      unique: counts[0]?.unique || 0,
      visits: counts[0]?.visits || 0,
    };
  },
);
post(
  "visits",
  {
    branch: code,
    station: code,
    mode: z.enum(["Entry", "Exit"]),
    token: z.string().regex(/^[\w-]{32}$/),
  },
  async (actor, { branch, station, mode, token }) => {
    const { student, erp, name } = await libraryScan(token, actor);
    const last = await Visit.findOne({ student, branch }).sort({ createdAt: -1 });
    if (last && Date.now() - Number(last.exit || last.createdAt) < 5000)
      fail(409, "Wait five seconds before another scan.");
    if (mode === "Entry") {
      if (last?.open) fail(409, "Already inside this branch.");
      const row = await Visit.create({
        student,
        erp,
        branch,
        station,
        date: today(),
        operator: actor._id,
      });
      return { id: row.id, name, erp };
    }
    if (!last?.open) fail(409, "No matching entry.");
    last.set({ open: false, exit: new Date(), exitOperator: actor._id, exitStation: station });
    await last.save();
    return { id: last.id, name, erp };
  },
);
post(
  "visits/correct",
  { visit: id, reason: z.string().trim().min(8).max(240), station: code },
  async (actor, input) => {
    const row = await Visit.findOneAndUpdate(
      { _id: input.visit, open: true },
      {
        $set: {
          open: false,
          exit: new Date(),
          correction: input.reason,
          exitOperator: actor._id,
          exitStation: input.station,
        },
      },
    );
    if (!row) fail(409, "Visit already closed.");
    return { id: row.id };
  },
);
const range = { room: code, start: date, end: date };
async function roomFor({ room, start, end }) {
  if (start < today() || start >= end)
    fail(400, "Choose a current or future stay ending after arrival.");
  const f = await Facility.findOne({ kind: "Hostel", code: room, archived: false });
  if (!f) fail(404, "Room unavailable.");
  return f;
}
const stays = (start) => ({
  kind: "Hostel",
  status: "Active",
  ...(start === today() ? {} : { due: { $gt: start } }),
});
get(
  "beds",
  {
    ...range,
    sort: z.literal("unit").optional(),
    filter: z.enum(["Available", "Occupied", "Reserved", "Hold", "Maintenance"]).optional(),
  },
  async (p) => {
    const room = await roomFor(p);
    const occupied = await Allocation.find({ facility: room._id, ...stays(p.start) })
      .select("unit")
      .lean();
    const upcoming = await Booking.find({ facility: room._id, ...overlaps(p.start, p.end) })
      .populate("student", "name")
      .sort({ start: 1 })
      .lean();
    const rows = Array.from({ length: room.capacity }, (_, i) => {
      const unit = i + 1,
        bookings = upcoming.filter((r) => r.unit === unit);
      const status = occupied.some((r) => r.unit === unit)
        ? "Occupied"
        : bookings[0]?.status || "Available";
      return { _id: room.id + "-" + unit, unit, status, bookings };
    });
    const items = rows.filter(
      (r) => (!p.filter || r.status === p.filter) && String(r.unit).includes(p.q),
    );
    if (p.order === "desc") items.reverse();
    return {
      items: items.slice((p.page - 1) * p.size, p.page * p.size),
      total: items.length,
      page: p.page,
      size: p.size,
      capacity: room.capacity,
      available: rows.filter((r) => r.status === "Available").length,
      stamp: new Date(),
    };
  },
);
post(
  "beds",
  {
    ...range,
    unit: z.number().int().positive().max(1000),
    mode: z.enum(["Hold", "Maintenance"]),
    email: z.email().toLowerCase().optional(),
  },
  async (actor, input) => {
    const room = await roomFor(input),
      { start, end, unit, mode } = input;
    const student =
      mode === "Hold"
        ? await User.findOne({ email: input.email || "", role: "student", active: true })
        : null;
    if (mode === "Hold" && !student) fail(400, "Choose an active student.");
    const choices = [{ facility: room._id, unit }];
    if (student) choices.push({ student: student._id });
    if (
      unit > room.capacity ||
      (await Booking.exists({ $and: [overlaps(start, end), { $or: choices }] })) ||
      (await Allocation.exists({ ...stays(start), $or: choices }))
    )
      fail(409, "Bed or student already booked.");
    const b = await Booking.create({
      facility: room._id,
      unit,
      student: student?._id,
      start,
      end,
      status: mode,
      operator: actor._id,
      expires: student ? new Date(Date.now() + 900000) : undefined,
    });
    return { id: b.id };
  },
);
post(
  "beds/change",
  { booking: id, action: z.enum(["Confirm", "Cancel", "Check in"]) },
  async (actor, { booking, action }) => {
    const b = await Booking.findById(booking);
    if (
      !b ||
      !["Hold", "Reserved", "Maintenance"].includes(b.status) ||
      b.end <= today() ||
      (b.status === "Hold" && b.expires <= new Date())
    )
      fail(409, "Booking expired or unavailable.");
    if (action === "Cancel") b.status = "Cancelled";
    else if (action === "Confirm" && b.status === "Hold") b.status = "Reserved";
    else if (action === "Check in" && b.status === "Reserved" && b.start <= today()) {
      const f = await Facility.findById(b.facility),
        user = await User.findById(b.student);
      if (!user?.active || !f) fail(409, "Student or room unavailable.");
      b.status = "Checked in";
      await b.save();
      const entry = await manage(actor, "assign", f.id, {
        version: f.__v,
        email: user.email,
        unit: b.unit,
        due: b.end,
      });
      b.allocation = entry._id;
    } else fail(409, "Invalid booking transition.");
    await b.save();
    return { id: b.id };
  },
);
