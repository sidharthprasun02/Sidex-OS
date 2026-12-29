import { Enrollment } from "../models/Academic.js";
import { Release } from "../models/Support.js";
import { Slot } from "../models/Teaching.js";
import { studentScope } from "./registrar.js";

const localDate = (value) => new Date(+value + 19800000).toISOString().slice(0, 10);
export async function pastStudentScope(actor, date) {
  const row = await Enrollment.findOne({ student: actor._id })
    .select("+sectionHistory +transitions.archive")
    .lean();
  if (!row || localDate(row.createdAt) > date) return { _id: null };
  const transition = row.transitions?.find((t) => t.date && localDate(t.date) > date);
  const semester = transition?.from ?? row.semester;
  const interval = row.sectionHistory?.find(
    (r) => r.semester === semester && r.start <= date && date < r.end,
  );
  if (interval)
    return {
      program: interval.program || row.program,
      batch: row.batch,
      section: interval.from,
      semester: interval.semester,
      _id: { $in: interval.mapping.map((m) => m.source) },
      ...(interval.electiveSince && interval.electiveSince <= date ? {} : { elective: null }),
    };
  if (transition) {
    const a = transition.archive;
    if (!a || a.start > date) return { _id: null };
    return {
      program: a.program,
      section: a.section,
      batch: a.batch,
      semester,
      _id: { $in: a.courses },
      ...(a.electiveSince && a.electiveSince <= date ? {} : { elective: null }),
    };
  }
  if (row.sectionSince > date) return { _id: null };
  return studentScope({ ...row, elective: row.electiveSince <= date ? row.elective : null });
}

// Start with the visible slots and undo later release events newest first.
// An edit can cross the viewer's scope. Check both ends independently.
export async function slotsAt(ids, date) {
  const boundary = new Date(Date.parse(date + "T00:00:00+05:30") + 86400000);
  const visible = new Set(ids.map(String));
  const current = await Slot.find({ course: { $in: ids }, createdAt: { $lt: boundary } }).lean();
  const map = new Map(current.map((s) => [String(s._id), s]));
  const events = Release.find({
    "entries.course": { $in: ids },
    createdAt: { $gte: boundary },
    kind: { $in: ["Published", "Added", "Edited", "Removed", "Reversed"] },
  })
    .select("kind entries")
    .sort({ createdAt: -1, _id: -1 })
    .lean()
    .cursor();
  for await (const event of events) {
    const entries = event.entries;
    if (["Published", "Added", "Edited"].includes(event.kind)) {
      for (const entry of entries) map.delete(String(entry.slot));
    }
    const restore =
      event.kind === "Edited"
        ? entries.slice(0, 1)
        : ["Removed", "Reversed"].includes(event.kind)
          ? entries
          : [];
    for (const e of restore)
      if (visible.has(String(e.course))) map.set(String(e.slot), { ...e, _id: e.slot });
  }
  return [...map.values()];
}
