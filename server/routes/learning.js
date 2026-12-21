import { Lesson, Attempt } from "../models/Learning.js";
import { Router } from "express";
import { z } from "zod";
import { checkPermission } from "../middleware/auth.js";
import { id } from "../config/academicValidation.js";
import { validate, fail, ok } from "../utils/http.js";
import { target, mutate } from "../services/registrar.js";

export const attachment = z
  .string()
  .trim()
  .max(1000)
  .url()
  .refine((v) => {
    if (!URL.canParse(v)) return false;
    const u = new URL(v);
    return /^https:\/\//i.test(v) && u.protocol === "https:" && !u.username && !u.password;
  }, "Use an HTTPS file link")
  .optional();
const text = (max) => z.string().trim().min(1).max(max);
const choice = z.number().int().min(0).max(2);
const question = z.strictObject({
  prompt: text(240),
  options: z
    .array(text(120))
    .length(3)
    .refine((a) => new Set(a).size === 3, "Use distinct options"),
  correct: choice,
  feedback: text(240),
});
const query = z.strictObject({
  course: id,
  page: z.coerce.number().int().min(1).max(100000),
  size: z.coerce.number().int().min(1).max(20),
  q: z.string().trim().max(80),
  order: z.enum(["asc", "desc"]),
  sort: z.enum(["title", "createdAt"]),
  filter: z.enum(["Quiz", "Reading"]).optional(),
});
export const learning = Router();
const permit = (a) => checkPermission("assignments", a);
learning.get("/lessons", permit("read"), async (req, res) => {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) fail(400, "Invalid lesson filters.");
  const { course, page, size, q, order, sort, filter } = parsed.data;
  await target("courses", course, req.user);
  const where = { course };
  if (filter) where.quiz = filter === "Quiz";
  if (q) where.title = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const student = req.user.role === "student",
    dir = order === "asc" ? 1 : -1;
  const [rows, total, ids] = await Promise.all([
    Lesson.find(where)
      .sort({ [sort]: dir, _id: dir })
      .skip((page - 1) * size)
      .limit(size)
      .lean(),
    Lesson.countDocuments(where),
    Lesson.distinct("_id", { course }),
  ]);
  const match = { lesson: { $in: ids }, ...(student ? { student: req.user._id } : {}) };
  const done = student ? await Attempt.countDocuments(match) : undefined;
  const stats = await Attempt.aggregate([
    { $match: { ...match, lesson: { $in: rows.map((r) => r._id) } } },
    {
      $group: {
        _id: "$lesson",
        count: { $sum: 1 },
        mean: { $avg: "$score" },
        answers: { $first: "$answers" },
      },
    },
  ]);
  const items = rows.map((r) => {
    const summary = stats.find((s) => s._id.equals(r._id));
    const reveal = !student || !!summary;
    return {
      ...r,
      questions: r.questions.map(({ prompt, options, correct, feedback }) => ({
        prompt,
        options,
        ...(reveal ? { correct, feedback } : {}),
      })),
      count: summary?.count || 0,
      mean: summary?.mean,
      answers: student ? summary?.answers : undefined,
    };
  });
  ok(res, { items, total, page, size, done, lessons: ids.length });
});
learning.post(
  "/lessons",
  permit("create"),
  validate(
    z.strictObject({
      course: id,
      title: text(120),
      notes: text(3000),
      attachment,
      questions: z.array(question).max(5),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        await target("courses", req.body.course, req.user);
        const row = await Lesson.create({
          ...req.body,
          author: req.user._id,
          quiz: req.body.questions.length > 0,
        });
        return { id: row.id };
      }),
      201,
    );
  },
);
learning.post(
  "/lessons/complete",
  permit("submit"),
  validate(z.strictObject({ lesson: id, answers: z.array(choice).max(5) })),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        const row = await Lesson.findById(req.body.lesson);
        if (!row) fail(404, "Lesson unavailable.");
        await target("courses", String(row.course), req.user);
        const { answers } = req.body;
        if (answers.length !== row.questions.length) fail(400, "Answer every question.");
        const key = { lesson: row._id, student: req.user._id };
        if (await Attempt.exists(key)) fail(409, "Already completed.");
        const score = answers.filter((a, i) => a === row.questions[i].correct).length;
        const result = await Attempt.create({ ...key, score, answers });
        return { id: result.id, score };
      }),
      201,
    );
  },
);
