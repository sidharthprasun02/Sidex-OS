import { batch } from "../utils/coalesce.js";
import { User } from "../models/User.js";
import { Course, Enrollment } from "../models/Academic.js";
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
export const enrollments = batch(async (ids) => {
  const rows = byOwner(
    await Enrollment.find({ student: { $in: ids } })
      .select("student department program batch semester section elective term rollNumber")
      .lean(),
  );
  return ids.map((id) => rows(id)[0]);
});
export const currentCourses = batch(async (ids) => {
  const entries = await Promise.all(ids.map(enrollments));
  const filters = entries.map(studentScope);
  const unique = new Map(filters.map((f) => [JSON.stringify(f), f]));
  const courses = await Course.find({ $or: [...unique.values()] })
    .select("department program batch semester section elective electiveTerm code name")
    .sort({ code: 1 })
    .lean();
  const matchesByFilter = new Map();
  for (const [key, filter] of unique) {
    const { $or: choices, ...fields } = filter;
    matchesByFilter.set(
      key,
      courses.filter((c) => {
        const matches = (where) =>
          Object.entries(where).every(([key, val]) =>
            val === null ? c[key] == null : String(c[key]) === String(val),
          );
        return choices && matches(fields) && choices.some(matches);
      }),
    );
  }
  return filters.map((f) => [...matchesByFilter.get(JSON.stringify(f))]);
});
export const marksFor = batch(async (jobs) => {
  const owned = byOwner(await Mark.find({ student: { $in: jobs.map((j) => j.student) } }).lean());
  const sets = jobs.map(
    ({ student, ids }) => new Set([...ids, ...owned(student).map((m) => m.course)].map(String)),
  );
  const all = await Course.find({ _id: { $in: [...new Set(sets.flatMap((s) => [...s]))] } })
    .populate("program", "name code")
    .lean();
  return jobs.map(({ student }, i) => ({
    courses: all.filter((c) => sets[i].has(String(c._id))),
    marks: owned(student).filter((m) => m.withheld !== true),
  }));
});
