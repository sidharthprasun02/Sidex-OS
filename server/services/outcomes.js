import { Course, Program } from "../models/Academic.js";
import { Lesson, Attempt } from "../models/Learning.js";
import { scope } from "./registrar.js";

// Each submitted attempt has equal weight. No answer keys or individual scores leave MongoDB.
export async function outcomes(actor, { page, size, sort, order, filter, q }) {
  const direction = order === "desc" ? -1 : 1;
  const stages = [
    { $match: await scope(actor, "courses") },
    {
      $lookup: {
        from: Lesson.collection.name,
        localField: "_id",
        foreignField: "course",
        pipeline: [
          { $match: { quiz: true, goal: { $gt: 0 }, "questions.0": { $exists: true } } },
          {
            $project: {
              goal: 1,
              programOutcome: 1,
              specificOutcome: 1,
              session: 1,
              maximum: { $size: "$questions" },
            },
          },
        ],
        as: "lesson",
      },
    },
    { $unwind: "$lesson" },
    {
      $lookup: {
        from: Attempt.collection.name,
        localField: "lesson._id",
        foreignField: "lesson",
        let: { max: "$lesson.maximum", goal: "$lesson.goal" },
        pipeline: [
          { $project: { _id: 0, percent: { $multiply: [100, { $divide: ["$score", "$$max"] }] } } },
          {
            $group: {
              _id: null,
              n: { $sum: 1 },
              total: { $sum: "$percent" },
              met: { $sum: { $cond: [{ $gte: ["$percent", "$$goal"] }, 1, 0] } },
            },
          },
        ],
        as: "scores",
      },
    },
    { $unwind: { path: "$scores", preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: {
          program: "$program",
          batch: "$batch",
          session: { $ifNull: ["$lesson.session", "Unspecified"] },
          po: "$lesson.programOutcome",
          pso: { $ifNull: ["$lesson.specificOutcome", ""] },
        },
        quizzes: { $sum: 1 },
        attempts: { $sum: "$scores.n" },
        sum: { $sum: "$scores.total" },
        met: { $sum: "$scores.met" },
      },
    },
    {
      $lookup: {
        from: Program.collection.name,
        localField: "_id.program",
        foreignField: "_id",
        as: "programme",
      },
    },
    {
      $project: {
        _id: 0,
        program: { $first: "$programme.code" },
        batch: "$_id.batch",
        session: "$_id.session",
        po: "$_id.po",
        pso: "$_id.pso",
        attempts: 1,
        quizzes: 1,
        met: 1,
        mean: { $cond: [{ $gt: ["$attempts", 0] }, { $divide: ["$sum", "$attempts"] }, null] },
      },
    },
  ];
  if (q) {
    const value = q.replace(/[^a-zA-Z0-9 ]/g, "\\$&");
    stages.push({
      $match: {
        $or: ["program", "session", "po", "pso"].map((k) => ({
          [k]: { $regex: value, $options: "i" },
        })),
      },
    });
  }
  if (filter) stages.push({ $match: { attempts: filter === "No submissions" ? 0 : { $gt: 0 } } });
  stages.push({
    $facet: {
      items: [
        {
          $sort: {
            [sort]: direction,
            ...Object.fromEntries(
              ["program", "batch", "session", "po", "pso"]
                .filter((k) => k !== sort)
                .map((k) => [k, 1]),
            ),
          },
        },
        { $skip: (page - 1) * size },
        { $limit: size },
      ],
      count: [{ $count: "n" }],
    },
  });
  const [result] = await Course.aggregate(stages);
  return {
    page,
    size,
    total: result.count[0]?.n || 0,
    items: result.items.map((r) => ({
      ...r,
      _id: JSON.stringify([r.program, r.batch, r.session, r.po, r.pso]),
    })),
  };
}
