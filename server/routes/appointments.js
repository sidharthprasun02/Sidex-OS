import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middleware/auth.js";
import { Appointment } from "../models/Support.js";
import { Duty } from "../models/Duty.js";

import { id } from "../config/academicValidation.js";
import { mutate } from "../services/registrar.js";
import { fail, ok, validate } from "../utils/http.js";
export const appointments = Router();
const path = "/appointments";
const roles = authorize("faculty", "student");
const duration = 30 * 60000;
async function grants(now) {
  const rows = await Duty.find({
    duty: "counsellor",
    revokedAt: null,
    start: { $lte: now },
    expiry: { $gt: now },
  })
    .populate({ path: "holder", select: "name", match: { active: true, role: "faculty" } })
    .lean();
  return rows.filter((r) => r.holder);
}
const providerFor = (list, user) => list.find((g) => g.holder._id.equals(user._id));
appointments.get(path, roles, async (req, res) => {
  const params = z
    .strictObject({
      q: z.string().max(10).default(""),
      page: z.coerce.number().int().min(1).max(10000).default(1),
      size: z.coerce.number().int().min(1).max(30).default(10),
      sort: z.literal("start").default("start"),
      order: z.enum(["asc", "desc"]).default("asc"),
      filter: z.enum(["Available", "Booked", "Completed", "Cancelled"]).optional(),
    })
    .safeParse(req.query);
  if (!params.success) fail(400, "Check appointment filters.");
  const { q, page, size, order, filter } = params.data;
  const now = new Date(),
    list = await grants(now),
    student = req.user.role === "student";
  if (!student && !providerFor(list, req.user)) fail(403, "An active counsellor duty is required.");
  const where = student
    ? {
        $or: [
          { student: req.user._id },
          ...list.map((g) => ({
            provider: g.holder._id,
            state: "Available",
            start: { $gt: now, $lte: new Date(g.expiry.getTime() - duration) },
          })),
        ],
      }
    : { provider: req.user._id };
  if (filter) where.state = filter;
  if (q) {
    if (!z.iso.date().safeParse(q).success) fail(400, "Use YYYY-MM-DD.");
    const begin = new Date(q + "T00:00:00+05:30");
    where.start = { $gte: begin, $lt: new Date(+begin + 86400000) };
  }
  const rows = await Appointment.find(where)
    .select("-history")
    .populate("provider", "name")
    .populate("student", "name")
    .sort({ start: order === "asc" ? 1 : -1, _id: 1 })
    .skip((page - 1) * size)
    .limit(size)
    .lean();
  const items = rows.map((r) => ({
    _id: r._id,
    version: r.__v,
    state: r.state,
    start: r.start,
    person: student ? r.provider?.name : r.student?.name,
    actions:
      r.start > now
        ? r.state === "Available"
          ? [student ? "Book" : "Cancel"]
          : r.state === "Booked"
            ? ["Cancel"]
            : []
        : !student && r.state === "Booked"
          ? ["Complete"]
          : [],
  }));
  ok(res, { items, total: await Appointment.countDocuments(where), size, page });
});
appointments.post(
  path,
  roles,
  validate(
    z.union([
      z.strictObject({
        action: z.literal("Publish"),
        date: z.iso.date(),
        time: z.string().regex(/^([01]\d|2[0-3]):(00|30)$/),
      }),
      z.strictObject({
        action: z.enum(["Book", "Cancel", "Complete"]),
        slot: id,
        version: z.number().int().nonnegative(),
      }),
    ]),
  ),
  async (req, res) => {
    const { action, date, time, slot, version } = req.body;
    const actor = req.user._id,
      student = req.user.role === "student";
    ok(
      res,
      await mutate(async () => {
        const now = new Date(),
          list = await grants(now),
          grant = providerFor(list, req.user);
        if (!student && !grant) fail(403, "An active counsellor duty is required.");
        if (action === "Publish") {
          if (student) fail(403, "Duty required.");
          const start = new Date(date + "T" + time + ":00+05:30");
          if (start <= now || +start + duration > +grant.expiry)
            fail(400, "Choose a future slot within your duty.");
          const created = await Appointment.create({
            provider: actor,
            start,
            history: [{ actor, action }],
          });
          return { id: created.id };
        }
        const row = await Appointment.findOne({
          _id: slot,
          __v: version,
          ...(student
            ? action === "Book"
              ? { state: "Available" }
              : { student: actor }
            : { provider: actor }),
        });
        if (!row) fail(409, "Slot unavailable. Refresh first.");
        if (action === "Book") {
          if (
            !student ||
            row.start <= now ||
            !list.some(
              (g) => g.holder._id.equals(row.provider) && +g.expiry >= +row.start + duration,
            )
          )
            fail(409, "Slot unavailable.");
          if (await Appointment.exists({ student: actor, state: "Booked", start: { $gt: now } }))
            fail(409, "Cancel your existing booking before booking again.");
          row.student = actor;
          row.state = "Booked";
        } else if (action === "Cancel") {
          if (row.start <= now || !["Available", "Booked"].includes(row.state))
            fail(409, "Cancellation unavailable.");
          row.state = "Cancelled";
        } else {
          if (student || row.state !== "Booked" || row.start > now)
            fail(403, "Completion unavailable.");
          row.state = "Completed";
        }
        row.history.push({ actor, action });
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
