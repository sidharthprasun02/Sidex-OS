import { User } from "../models/User.js";
import { plan } from "./planner.js";
import { today } from "./operations.js";
import { Release } from "../models/Support.js";
import { Duty, activeDuty } from "../models/Duty.js";
import { Slot } from "../models/Teaching.js";
import { Lecture } from "../models/Lecture.js";
import { Course } from "../models/Academic.js";
import { mutate } from "./registrar.js";
import { fail } from "../utils/http.js";

async function access(actor, review = false) {
  if (!review && actor.role === "hod" && actor.department) return { department: actor.department };
  if (!review && actor.role === "super_admin") return {};
  if (actor.role === "admin" && (await Duty.exists(activeDuty(actor, "registrar"))))
    return { status: "Pending" };
  fail(403, "An active registrar mandate is required for review.");
}
export async function history(actor, { page, size, q, filter, order }) {
  const where = await access(actor);
  if (filter && actor.role !== "admin") where.status = filter;
  if (q) where["entries.label"] = { $regex: q.replace(/[^a-zA-Z0-9 ]/g, "\\$&"), $options: "i" };
  const sort = order === "asc" ? 1 : -1;
  const items = await Release.find(where)
    .sort({ createdAt: sort, _id: sort })
    .skip((page - 1) * size)
    .limit(size)
    .populate("author requester reviewer", "name")
    .lean();
  return { items, total: await Release.countDocuments(where), page, size };
}
export function revise(actor, { release, action, reason }) {
  return mutate(async () => {
    if (action === "submit") {
      if (actor.role === "admin") fail(403, "Planner required.");
      const row = await Release.findOneAndUpdate(
        { _id: release, ...(await access(actor)), author: actor._id, status: "Draft" },
        { $set: { status: "Pending", reason, requester: actor._id, requestedAt: new Date() } },
      );
      if (!row) fail(409, "Only the author can submit an open draft.");
      return { id: row.id };
    }
    if (action === "cancel") {
      if (actor.role === "admin") fail(403, "Planner required.");
      const row = await Release.findOneAndUpdate(
        { _id: release, ...(await access(actor)), status: { $in: ["Scheduled", "Draft"] } },
        {
          $set: {
            status: "Cancelled",
            decision: reason,
            reviewer: actor._id,
            reviewedAt: new Date(),
          },
        },
      );
      if (!row) fail(409, "Schedule unavailable.");
      return { id: row.id };
    }
    const review = action !== "request";
    if (!review && actor.role === "admin") fail(403, "Only planners can request a reversal.");
    const where = await access(actor, review);
    const row = await Release.findOne({
      _id: release,
      ...where,
      kind: review ? { $in: ["Published", "Draft"] } : "Published",
    }).select("+settings +digest");
    if (!row) fail(404, "Release unavailable.");
    if (!review) {
      if (row.status !== "Active") fail(409, "Release already reviewed or pending.");
      row.set({ status: "Pending", reason, requester: actor._id, requestedAt: new Date() });
    } else {
      if ([row.author, row.requester].some((id) => String(id) === String(actor._id)))
        fail(403, "Independent reviewer required.");
      row.set({
        decision: reason,
        reviewer: actor._id,
        reviewedAt: new Date(),
        status: action === "approve" ? "Reversed" : "Rejected",
      });
      if (row.kind === "Draft" && action === "approve") {
        const author = await User.findOne({
          _id: row.author,
          active: true,
          ...(row.department
            ? { role: "hod", department: row.department }
            : { role: "super_admin" }),
        });
        if (!author) fail(409, "Planner authority changed.");
        const input = { ...row.settings, effective: row.effective };
        if (row.effective > today()) {
          const preview = await plan(author, input);
          if (preview.digest !== row.digest) fail(409, "Draft changed. Reject and regenerate.");
          row.status = "Scheduled";
        } else {
          await plan(author, { ...input, confirm: row.digest }, row);
          row.status = "Recorded";
        }
      } else if (action === "approve") {
        const ids = row.entries.map((e) => e.slot);
        const slots = await Slot.find({ _id: { $in: ids } }).lean();
        const map = new Map(slots.map((s) => [String(s._id), s]));
        if (
          !ids.length ||
          row.entries.some((e) => {
            const s = map.get(String(e.slot));
            return (
              !s ||
              s.__v !== 0 ||
              ["course", "day", "start", "end", "room"].some((k) => String(s[k]) !== String(e[k]))
            );
          })
        )
          fail(409, "Published periods changed. Review the current timetable.");
        if (
          row.department &&
          (await Course.exists({
            _id: { $in: slots.map((s) => s.course) },
            department: { $ne: row.department },
          }))
        )
          fail(409, "Course scope changed.");
        if (await Lecture.exists({ slot: { $in: ids } }))
          fail(409, "Recorded lectures or cover assignments protect this release.");
        const result = await Slot.deleteMany({ _id: { $in: ids }, __v: 0 });
        if (result.deletedCount !== ids.length) fail(409, "Timetable changed.");
        await Release.create({
          author: actor._id,
          department: row.department,
          kind: "Reversed",
          status: "Recorded",
          original: row._id,
          entries: row.entries,
        });
      }
    }
    await row.save();
    return { id: row.id, status: row.status };
  });
}
