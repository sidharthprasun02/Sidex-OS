import { createHash } from "node:crypto";
import { Course } from "../models/Academic.js";
import { Slot } from "../models/Teaching.js";
import { Lecture } from "../models/Lecture.js";
import { today } from "./operations.js";
import { scope, mutate } from "./registrar.js";
import { fail } from "../utils/http.js";

export const group = (c) => [c.program, c.batch, c.semester, c.section].join("/");
const clock = (h) => String(h).padStart(2, "0") + ":00";
export function generate(courses, existing, rooms, periods, cover = []) {
  const occupied = [...existing],
    items = [],
    unplaced = [];
  const days = [1, 2, 3, 4, 5],
    hours = [9, 10, 11, 13, 14, 15];
  const count = new Map();
  for (const s of existing)
    count.set(String(s.course._id), (count.get(String(s.course._id)) || 0) + 1);
  for (let round = 0; round < periods; round++) {
    for (const course of courses) {
      const key = String(course._id);
      if ((count.get(key) || 0) > round) continue;
      const freeDays = days.filter(
        (d) => !occupied.some((s) => s.day === d && String(s.course._id) === key),
      );
      const label = [course.code, course.batch, "Sem " + course.semester, course.section].join(
        " · ",
      );
      let found = false;
      search: for (const hour of hours)
        for (const day of freeDays) {
          const start = clock(hour),
            end = clock(hour + 1);
          const conflicts = occupied.filter((s) => s.day === day && s.start < end && s.end > start);
          if (
            cover.some(
              (r) =>
                r.day === day &&
                r.start < end &&
                r.end > start &&
                String(r.instructor) === String(course.faculty),
            )
          )
            continue;
          if (
            conflicts.some(
              (s) =>
                String(s.course.faculty) === String(course.faculty) ||
                group(s.course) === group(course),
            )
          )
            continue;
          const room = rooms.find((r) => !conflicts.some((s) => s.room === r));
          if (!room) continue;
          const slot = { day, start, end, room };
          occupied.push({ ...slot, course });
          items.push({ ...slot, course: key, label, faculty: String(course.faculty) });
          count.set(key, (count.get(key) || 0) + 1);
          found = true;
          break search;
        }
      if (!found) unplaced.push(label);
    }
  }
  return { items, unplaced };
}
export async function plan(actor, { rooms, periods, confirm }) {
  async function run() {
    const courses = await Course.find(await scope(actor, "courses"))
      .sort({ code: 1, _id: 1 })
      .limit(101)
      .lean();
    if (courses.length > 100)
      fail(400, "Plan a smaller department through its HOD. Maximum 100 courses.");
    const slots = await Slot.find({})
      .populate("course", "faculty program batch semester section")
      .lean();
    if (slots.some((s) => !s.course))
      fail(409, "Repair incomplete timetable entries before planning.");
    const cover = await Lecture.find({ date: { $gte: today() }, completedAt: null })
      .select("day start end instructor")
      .lean();
    const result = generate(courses, slots, [...new Set(rooms)], periods, cover);
    const digest = createHash("sha256")
      .update(JSON.stringify([actor.id, rooms, periods, result]))
      .digest("hex");
    if (!confirm) return { ...result, digest };
    if (confirm !== digest || !result.items.length || result.unplaced.length)
      fail(409, "Plan incomplete or changed. Generate a new preview.");
    const saved = await Slot.insertMany(
      result.items.map(({ course, day, start, end, room }) => ({
        course,
        day,
        start,
        end,
        room,
        updatedBy: actor._id,
      })),
    );
    return { id: saved[0].id, saved: saved.length };
  }
  return confirm ? mutate(run) : run();
}
