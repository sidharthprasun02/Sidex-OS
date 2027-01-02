import { batch, batchLimit } from "../utils/coalesce.js";
import { User } from "../models/User.js";
import { Types } from "mongoose";
import { Course, Enrollment, Program } from "../models/Academic.js";
import { Mark } from "../models/Teaching.js";
import { studentScope } from "./registrar.js";

// Mongo applies the ownership predicate before each pipeline, including its sort and limit.
export function ownedRows(model, foreignField = "student") {
  const load = batch(async (jobs) => {
    const groups = new Map(),
      answers = [];
    jobs.forEach(({ student, pipeline }, index) => {
      const key = JSON.stringify(pipeline);
      if (!groups.has(key)) groups.set(key, { pipeline, requests: [] });
      groups.get(key).requests.push({ student, index });
    });
    await Promise.all(
      [...groups.values()].map(async ({ pipeline, requests }) => {
        const rows = await User.aggregate([
          { $match: { _id: { $in: requests.map((r) => r.student) } } },
          { $project: { _id: 1 } },
          {
            $lookup: {
              from: model.collection.name,
              localField: "_id",
              foreignField,
              pipeline,
              as: "owned",
            },
          },
        ]);
        const map = new Map(rows.map((r) => [String(r._id), r.owned]));
        for (const { student, index } of requests)
          answers[index] = [...(map.get(String(student)) || [])];
      }),
    );
    return answers;
  });
  return (student, pipeline) => load({ student, pipeline });
}

const byOwner = (rows) => {
  const map = new Map();
  for (const r of rows) {
    const key = String(r.student);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
  return (id) => map.get(String(id)) || [];
};
async function loadEnrollments(ids) {
  const rows = byOwner(
    await Enrollment.find({ student: { $in: ids } })
      .batchSize(batchLimit)
      .select("student department program batch semester section elective term rollNumber")
      .lean(),
  );
  return ids.map((id) => rows(id)[0]);
}
export const enrollments = batch(loadEnrollments);
async function courseSet(entries, extra = [], withProgram = false) {
  const filters = entries.map(studentScope);
  const keys = filters.map((filter) => JSON.stringify(filter));
  const unique = new Map(filters.map((f, i) => [keys[i], f]));
  const scopes = [...unique.values()];
  if (extra.length) scopes.push({ _id: { $in: extra.map((id) => new Types.ObjectId(id)) } });
  const courses = scopes.length
    ? withProgram
      ? await Course.aggregate([
          { $match: { $or: scopes } },
          { $sort: { code: 1, _id: 1 } },
          {
            $lookup: {
              from: Program.collection.name,
              localField: "program",
              foreignField: "_id",
              as: "details",
            },
          },
          {
            $project: {
              department: 1,
              program: 1,
              batch: 1,
              semester: 1,
              section: 1,
              elective: 1,
              electiveTerm: 1,
              code: 1,
              name: 1,
              credits: 1,
              "details.name": 1,
              "details.code": 1,
              "details._id": 1,
            },
          },
        ])
      : await Course.find({ $or: scopes })
          .select(
            "department program batch semester section elective electiveTerm code name credits",
          )
          .sort({ code: 1, _id: 1 })
          .lean()
    : [];
  // Narrow candidates before the full ownership and elective checks. Preserve
  // query order within a class, including courses loaded for historical marks.
  const classKey = (row) =>
    JSON.stringify([row.department, row.program, row.batch, row.semester, row.section].map(String));
  const classes = new Map();
  for (const course of courses) {
    const key = classKey(course);
    if (!classes.has(key)) classes.set(key, []);
    classes.get(key).push(course);
  }
  const matchesByFilter = new Map();
  for (const [key, filter] of unique) {
    const { $or: choices, ...fields } = filter;
    matchesByFilter.set(
      key,
      (classes.get(classKey(fields)) ?? []).filter((c) => {
        const matches = (where) =>
          Object.entries(where).every(([key, val]) =>
            val === null ? c[key] == null : String(c[key]) === String(val),
          );
        return choices && matches(fields) && choices.some(matches);
      }),
    );
  }

  return { courses, personal: keys.map((key) => matchesByFilter.get(key)) };
}
export const currentCourses = batch(async (ids) => {
  // Reuse the scoped enrollment for the day view and notice targeting.
  // Project the public fields explicitly before exposing the profile.
  const entries = await loadEnrollments(ids);
  const [{ personal }, programs] = await Promise.all([
    courseSet(entries),
    Program.find({
      _id: { $in: [...new Set(entries.filter(Boolean).map((e) => String(e.program)))] },
    })
      .select("code name")
      .lean(),
  ]);
  const byProgram = new Map(programs.map((p) => [String(p._id), p]));
  return personal.map((courses, i) => {
    const e = entries[i];
    if (!e) return { courses, enrollment: null };
    const { _id, rollNumber, section, batch, semester } = e;
    return {
      courses,
      enrollment: {
        _id,
        rollNumber,
        section,
        batch,
        semester,
        program: byProgram.get(String(e.program)) ?? null,
      },
    };
  });
});
export const marksFor = batch(async (jobs) => {
  const needsScope = jobs.filter((job) => !job.scopedCourses);
  const [entries, records] = await Promise.all([
    needsScope.length ? loadEnrollments(needsScope.map((job) => job.student)) : [],
    Mark.find({ student: { $in: jobs.map((job) => job.student) } })
      .batchSize(batchLimit)
      .select("student course internal external scale withheld")
      .lean(),
  ]);
  const owned = byOwner(records);
  // A dashboard already resolved its own current courses. Only fetch
  // historical courses and independently scoped transcript requests.
  const snapshots = jobs.map(
    ({ scopedCourses, program }) =>
      scopedCourses && new Map(scopedCourses.map((c) => [String(c._id), { ...c, program }])),
  );
  const extra = new Set();
  jobs.forEach(({ student }, i) => {
    for (const row of owned(student)) {
      const id = String(row.course);
      if (!snapshots[i]?.has(id)) extra.add(id);
    }
  });
  const { courses, personal } = await courseSet(entries, [...extra], true);
  // Scope comparisons use raw IDs before population. Historical IDs are never
  // shared with classmates, even when requests share the same batch.
  for (const course of courses) {
    course.program = course.details[0] ?? null;
    delete course.details;
  }
  const index = new Map(courses.map((c) => [String(c._id), c]));
  let position = 0;
  return jobs.map(({ student }, i) => {
    const visible = snapshots[i]?.keys() ?? personal[position++].map((c) => c._id);
    const rows = owned(student);
    const included = new Set([...visible, ...rows.map((m) => m.course)].map(String));
    return {
      courses: [...included].map((id) => snapshots[i]?.get(id) ?? index.get(id)).filter(Boolean),
      marks: rows.filter((m) => m.withheld !== true),
    };
  });
});
