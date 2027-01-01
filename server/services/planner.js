import { User } from "../models/User.js";
import { Audit } from "../models/Operations.js";
import { Release } from "../models/Support.js";
import { Limit } from "../models/TeachingLimit.js";
import { Enrollment } from "../models/Academic.js";
import { SectionMove } from "../models/SectionMove.js";
import { context } from "../config/grading.js";
import { active, latest } from "../config/rules.js";
import { createHash } from "node:crypto";
import { Course } from "../models/Academic.js";
import { Slot } from "../models/Teaching.js";
import { Lecture } from "../models/Lecture.js";
import { today } from "./operations.js";
import { scope, mutate } from "./registrar.js";
import { fail } from "../utils/http.js";

export const group = (c) => [c.program, c.batch, c.semester, c.section].join("/");
const clock = (h) => String(h).padStart(2, "0") + ":00";

const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const duration = (s) => minutes(s.end) - minutes(s.start);
const defaults = [9, 10, 11, 13, 14, 15].map((h) => ({ start: clock(h), end: clock(h + 1) }));
const byTeacher = (a, b) => String(a.faculty) === String(b.faculty);
export function generate(courses, existing, rooms, periods, cover = [], options = {}) {
  const {
    days = [1, 2, 3, 4, 5],
    windows = defaults,
    dailyLimit = 12,
    limits = new Map(),
    sizes = new Map(),
  } = options;
  const resources = rooms
    .map((r) => (typeof r === "string" ? { name: r, capacity: Infinity, closed: [] } : r))
    .sort((a, b) => a.capacity - b.capacity);
  const occupied = [...existing],
    items = [],
    unplaced = [];
  const ordered = [...courses].sort(
    (a, b) => (sizes.get(group(b)) || 0) - (sizes.get(group(a)) || 0),
  );
  const started = performance.now();
  for (let round = 0; round < periods; round++)
    for (const course of ordered) {
      if (performance.now() - started > 3000)
        fail(422, "Planning time limit reached. Choose a smaller scope.");
      const same = occupied.filter((s) => String(s.course._id) === String(course._id));
      if (same.length > round) continue;
      const label = [course.code, course.batch, "Sem " + course.semester, course.section].join(
        " · ",
      );
      const size = sizes.get(group(course)) || 0;
      const suitable = resources.filter((r) => r.capacity >= size);
      if (!suitable.length) {
        unplaced.push(label + " — requires " + size + " seats");
        continue;
      }
      const teaching = occupied.filter((s) => byTeacher(s.course, course));
      const remaining =
        (limits.get(String(course.faculty)) ?? 18) * 60 -
        teaching.reduce((n, s) => n + duration(s), 0);
      if (!windows.some((w) => duration(w) <= remaining)) {
        unplaced.push(label + " — weekly teaching limit");
        continue;
      }
      let best;
      for (const day of days) {
        if (same.some((s) => s.day === day)) continue;
        const daily = teaching.filter((s) => s.day === day);
        if (daily.length >= dailyLimit) continue;
        const daySlots = occupied.filter((s) => s.day === day);
        const cohortLoad = daySlots.filter((s) => group(s.course) === group(course)).length;
        for (const { start, end } of windows) {
          if (duration({ start, end }) > remaining) continue;
          const overlaps = (s) => s.day === day && s.start < end && s.end > start;
          if (cover.some((r) => overlaps(r) && String(r.instructor) === String(course.faculty)))
            continue;
          const conflicts = daySlots.filter(overlaps);
          if (
            conflicts.some((s) => byTeacher(s.course, course) || group(s.course) === group(course))
          )
            continue;
          const room = suitable.find(
            (r) => !r.closed?.includes(day) && !conflicts.some((s) => s.room === r.name),
          );
          if (!room) continue;
          const gap = daily.length
            ? Math.min(
                ...daily.map((s) =>
                  Math.min(
                    Math.abs(minutes(start) - minutes(s.end)),
                    Math.abs(minutes(end) - minutes(s.start)),
                  ),
                ),
              )
            : 0;
          const score = (daily.length + cohortLoad) * 1440 + gap;
          if (!best || score < best.score)
            best = { score, slot: { day, start, end, room: room.name } };
        }
      }
      if (!best) {
        unplaced.push(label + " — no available day, instructor or room within limits");
        continue;
      }
      occupied.push({ ...best.slot, course });
      items.push({
        ...best.slot,
        course: String(course._id),
        label,
        faculty: String(course.faculty),
        size,
      });
    }
  return { items, unplaced };
}
export function validatePlan({ days, windows = defaults, rooms }) {
  const working = active().workingDays;
  days = days ?? working.filter((d) => d <= 5);
  if (!days.length || days.some((d) => !working.includes(d)) || new Set(days).size !== days.length)
    fail(400, "Select distinct academic working days.");
  if (new Set(rooms.map((r) => r.name ?? r)).size !== rooms.length)
    fail(400, "Room names must be unique.");
  if (windows.some((w, i) => duration(w) <= 0 || (i && w.start < windows[i - 1].end)))
    fail(400, "Periods must be ordered, positive and non-overlapping.");
  return days;
}
export async function plan(
  actor,
  { rooms, periods, confirm, days, windows = defaults, dailyLimit = 12, effective, draft = false },
  queued = null,
) {
  if (!queued && effective && effective < today()) fail(400, "Choose today or a later date.");
  days = validatePlan({ days, rooms, windows });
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
    const limits = new Map(
      (await Limit.find({ faculty: { $in: courses.map((c) => c.faculty) } }).lean()).map((l) => [
        String(l.faculty),
        l.hours,
      ]),
    );
    const sizes = new Map();
    const cohorts = courses.map(({ program, batch, semester, section }) => ({
      program,
      batch,
      semester,
      section,
    }));
    if (cohorts.length)
      for (const model of [Enrollment, SectionMove]) {
        const counts = await model.aggregate([
          { $match: { $or: cohorts, ...(model === SectionMove ? { status: "Scheduled" } : {}) } },
          {
            $group: {
              _id: {
                program: "$program",
                batch: "$batch",
                semester: "$semester",
                section: "$section",
              },
              count: { $sum: 1 },
            },
          },
        ]);
        for (const row of counts) {
          const key = group(row._id);
          sizes.set(key, (sizes.get(key) || 0) + row.count);
        }
      }
    const result = generate(courses, slots, rooms, periods, cover, {
      days,
      windows,
      dailyLimit,
      limits,
      sizes,
    });
    const digest = createHash("sha256")
      .update(
        JSON.stringify([
          String(actor._id),
          rooms,
          periods,
          days,
          windows,
          dailyLimit,
          effective,
          result,
        ]),
      )
      .digest("hex");
    if (!confirm) return { ...result, digest, reviewRequired: !!active().requirePlanReview };
    if (!queued && !draft && (await latest()).requirePlanReview)
      fail(409, "Save a draft and request registrar approval.");
    if (confirm !== digest || !result.items.length || result.unplaced.length)
      fail(409, "Plan incomplete or changed. Generate a new preview.");
    if (!queued && (draft || effective > today())) {
      const record = await Release.create({
        author: actor._id,
        department: actor.role === "hod" ? actor.department : null,
        kind: draft ? "Draft" : "Scheduled",
        status: draft ? "Draft" : "Scheduled",
        effective,
        digest,
        settings: { rooms, periods, days, windows, dailyLimit },
        entries: result.items.map(({ course, day, start, end, room, label }) => ({
          slot: new Slot()._id,
          course,
          day,
          start,
          end,
          room,
          label,
        })),
      });
      return { id: record.id, scheduled: !draft, draft };
    }
    const saved = await Slot.insertMany(
      result.items.map(({ course, day, start, end, room }, i) => ({
        ...(queued ? { _id: queued.entries[i].slot } : {}),
        course,
        day,
        start,
        end,
        room,
        updatedBy: actor._id,
      })),
    );
    const release = await Release.create({
      author: actor._id,
      department: actor.role === "hod" ? actor.department : null,
      kind: "Published",
      effective: effective || today(),
      original: queued?._id,
      status: "Active",
      entries: saved.map((s, i) => ({
        slot: s._id,
        course: s.course,
        day: s.day,
        start: s.start,
        end: s.end,
        room: s.room,
        label: result.items[i].label,
      })),
    });
    return { id: saved[0].id, release: release.id, saved: saved.length };
  }
  return confirm && !queued ? mutate(run) : run();
}

export function dueReleases(day) {
  return Release.find({ status: "Scheduled", effective: { $lte: day } })
    .sort({ effective: 1, _id: 1 })
    .limit(10)
    .select("_id")
    .lean();
}
export async function publishDue(day = today(), pending) {
  const due = { status: "Scheduled", effective: { $lte: day } };
  const jobs = pending ?? (await dueReleases(day));
  for (const job of jobs)
    await mutate(async () => {
      const row = await Release.findOne({ ...due, _id: job._id }).select("+settings +digest");
      if (!row) return;
      const actor = await User.findOne({
        _id: row.author,
        active: true,
        ...(row.department ? { role: "hod", department: row.department } : { role: "super_admin" }),
      });
      try {
        if (!actor) fail(409, "Publication authority changed.");
        await context.run(await latest(), () =>
          plan(actor, { ...row.settings, effective: row.effective, confirm: row.digest }, row),
        );
        row.status = "Recorded";
      } catch (e) {
        if (![400, 409, 422].includes(e.httpStatus)) throw e;
        row.status = "Blocked";
        row.decision = e.message;
      }
      await row.save();
      await Audit.create({
        actor: row.author,
        name: actor?.name || "Former planner",
        resource: "timetable",
        action: "scheduled" + row.status,
        target: row.id,
        count: row.entries.length,
      });
    });
}
