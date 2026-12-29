import { outcomes } from "../services/outcomes.js";
import { enabled } from "../config/tenant.js";
import { BankItem, Lesson, Attempt } from "../models/Learning.js";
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
const resources = ["Reading", "Video", "Online class", "Past paper", "Syllabus"];
const query = z.strictObject({
  course: id,
  page: z.coerce.number().int().min(1).max(100000),
  size: z.coerce.number().int().min(1).max(20),
  q: z.string().trim().max(80),
  order: z.enum(["asc", "desc"]),
  sort: z.enum(["title", "createdAt"]),
  filter: z.enum(["Quiz", ...resources]).optional(),
});
export const learning = Router();
const permit = (a) => checkPermission("assignments", a);
const reportQuery = query
  .omit({ course: true })
  .extend({
    view: z.literal("outcomes"),
    filter: z.enum(["With submissions", "No submissions"]).optional(),
    sort: z.enum(["program", "batch", "attempts", "mean", "quizzes"]),
  });
learning.get(
  "/lessons",
  permit("read"),
  (req, res, next) => {
    if (req.query.view !== "outcomes") return next();
    return checkPermission("performance", "read")(req, res, next);
  },
  async (req, res) => {
    if (req.query.view === "outcomes") {
      const parsed = reportQuery.safeParse(req.query);
      if (!parsed.success) fail(400, "Invalid outcome report filters.");
      return ok(res, await outcomes(req.user, parsed.data));
    }
    const parsed = query.safeParse(req.query);
    if (!parsed.success) fail(400, "Invalid lesson filters.");
    const { course, page, size, q, order, sort, filter } = parsed.data;
    await target("courses", course, req.user);
    const where = { course };
    if (filter === "Quiz") where.quiz = true;
    else if (filter === "Reading")
      Object.assign(where, { quiz: false, resource: { $in: [null, "Reading"] } });
    else if (filter) where.resource = filter;
    if (q)
      where.$or = ["title", "session", "outcome", "programOutcome", "specificOutcome"].map(
        (field) => ({
          [field]: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" },
        }),
      );
    const student = req.user.role === "student",
      dir = order === "asc" ? 1 : -1;
    const [rows, total, ids] = await Promise.all([
      Lesson.find(where)
        .select(student ? "-actions" : "+actions")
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
          receipt: { $first: "$_id" },
          completedAt: { $first: "$createdAt" },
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
        receipt: student ? summary?.receipt : undefined,
        completedAt: student ? summary?.completedAt : undefined,
        answers: student ? summary?.answers : undefined,
      };
    });
    ok(res, { items, total, page, size, done, lessons: ids.length });
  },
);
learning.post(
  "/lessons",
  permit("create"),
  validate(
    z.strictObject({
      course: id,
      title: text(120),
      notes: text(3000),
      attachment,
      resource: z.enum(resources).default("Reading"),
      session: text(60).optional(),
      outcome: text(50).optional(),
      programOutcome: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^PO[1-9][0-9]?$/)
        .optional(),
      specificOutcome: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^PSO[1-9][0-9]?$/)
        .optional(),
      goal: z.number().int().min(1).max(100).optional(),
      questions: z.array(question).max(5),
    }),
  ),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        await target("courses", req.body.course, req.user);
        if (req.body.resource !== "Reading" && !req.body.attachment)
          fail(400, "Provide an authorised HTTPS resource link.");
        if (["Syllabus", "Past paper"].includes(req.body.resource) && !req.body.session)
          fail(400, "Enter the academic session.");
        if (
          (req.body.programOutcome || req.body.specificOutcome || req.body.goal) &&
          (!req.body.outcome ||
            !req.body.programOutcome ||
            !req.body.goal ||
            !req.body.questions.length)
        )
          fail(400, "Mapping requires a quiz, course outcome, programme outcome and target.");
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

learning.post(
  "/lessons/:id/action",
  permit("read"),
  validate(
    z.strictObject({
      version: z.number().int().min(0),
      stage: z.enum(["Proposed", "Accepted", "Returned"]),
      note: z.string().trim().min(5).max(500),
      evidence: attachment,
    }),
  ),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid lesson.");
    const { stage, note, evidence, version } = req.body;
    const propose = stage === "Proposed";
    if (propose ? req.user.role !== "faculty" : !["hod", "super_admin"].includes(req.user.role))
      fail(403, "Insufficient review authority.");
    ok(
      res,
      await mutate(async () => {
        const row = await Lesson.findOne({
          _id: req.params.id,
          __v: version,
          goal: { $exists: true },
        }).select("+actions");
        if (!row) fail(409, "Review changed or outcome unavailable.");
        await target("courses", String(row.course), req.user);
        const last = row.actions.at(-1);
        if (
          propose
            ? last && last.stage !== "Returned"
            : last?.stage !== "Proposed" || last.by.equals(req.user._id)
        )
          fail(409, "Review step unavailable.");
        if (!(await Attempt.exists({ lesson: row._id }))) fail(409, "Collect quiz evidence first.");
        row.actions.push({ stage, note, evidence, by: req.user._id });
        row.increment();
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
const bankFields = z.strictObject({
  prompt: text(2000),
  solution: text(2000),
  unit: text(40),
  topic: text(100),
  outcome: text(100),
  type: z.enum(["MCQ", "Short", "Long", "Numerical", "Practical"]),
  difficulty: z.enum(["Easy", "Medium", "Hard"]),
  kind: z.enum(["Practice", "Restricted"]),
  marks: z.number().int().min(1).max(500),
  year: z.number().int().min(1900).max(2200),
  regulation: text(50),
  diagram: attachment,
});
learning.use("/questions", (req, res, next) => {
  if (!enabled("lessons")) fail(403, "Module unavailable.");
  next();
});
const bankAccess = (a) => checkPermission("questions", a);
learning.get("/questions", bankAccess("read"), async (req, res) => {
  const parsed = query
    .extend({
      size: z.coerce.number().int().min(1).max(50),
      sort: z.enum(["marks", "topic", "year", "createdAt"]),
      filter: z
        .enum([
          "Draft",
          "Approved",
          "Returned",
          "Practice",
          "Restricted",
          "Easy",
          "Medium",
          "Hard",
          "MCQ",
          "Short",
          "Long",
          "Numerical",
          "Practical",
        ])
        .optional(),
    })
    .safeParse(req.query);
  if (!parsed.success) fail(400, "Check question filters.");
  const { course, q, size, page, sort, order, filter } = parsed.data;
  await target("courses", course, req.user);
  const where = { course },
    student = req.user.role === "student";
  if (filter)
    where[
      ["Draft", "Approved", "Returned"].includes(filter)
        ? "stage"
        : ["Practice", "Restricted"].includes(filter)
          ? "kind"
          : ["Easy", "Medium", "Hard"].includes(filter)
            ? "difficulty"
            : "type"
    ] = filter;
  if (student) Object.assign(where, { stage: "Approved", kind: "Practice" });
  if (req.user.role === "faculty") where.author = req.user._id;
  if (q)
    where.$or = ["prompt", "unit", "topic", "outcome", "regulation"].map((k) => ({
      [k]: { $regex: q.replace(/[^a-zA-Z0-9 ]/g, "\\$&"), $options: "i" },
    }));
  const items = await BankItem.find(where)
    .select(
      student
        ? "prompt unit topic outcome type difficulty marks year regulation diagram"
        : " +solution +history",
    )
    .sort({ [sort]: order === "asc" ? 1 : -1, _id: 1 })
    .skip((page - 1) * size)
    .limit(size)
    .lean();
  ok(res, { items, page, size, total: await BankItem.countDocuments(where) });
});
learning.post(
  "/questions/paper",
  bankAccess("review"),
  validate(
    z.strictObject({
      course: id,
      marks: z.number().int().min(1).max(500),
      regulation: text(50),
      kind: z.enum(["Practice", "Restricted"]),
      difficulty: z.enum(["Easy", "Medium", "Hard"]).optional(),
    }),
  ),
  async (req, res) => {
    const { course, marks, regulation, kind, difficulty } = req.body;
    ok(
      res,
      await mutate(async () => {
        const subject = await target("courses", course, req.user);
        const pool = await BankItem.find({
          course,
          regulation,
          kind,
          stage: "Approved",
          marks: { $lte: marks },
          ...(difficulty ? { difficulty } : {}),
        })
          .select("prompt marks type unit diagram")
          .sort({ updatedAt: -1, _id: 1 })
          .limit(501)
          .lean();
        if (pool.length > 500) fail(409, "Narrow the selection to 500 items using difficulty.");
        // Descending sums prevent using a prompt twice. Prefer fewer questions for the same total.
        const paths = new Map([[0, []]]);
        for (const q of pool) {
          for (let total = marks; total >= q.marks; total--) {
            const prev = paths.get(total - q.marks);
            if (
              prev &&
              prev.length < 50 &&
              (!paths.has(total) || paths.get(total).length > prev.length + 1)
            )
              paths.set(total, [...prev, q]);
          }
          if (paths.get(marks)?.length === 1) break;
        }
        if (!paths.has(marks))
          fail(
            409,
            "No exact combination of up to 50 approved questions. Adjust the marks or filters.",
          );
        return {
          id: course,
          code: subject.code,
          name: subject.name,
          marks,
          regulation,
          kind,
          items: paths.get(marks),
          saved: paths.get(marks).length,
        };
      }),
    );
  },
);
const normalize = (s) => s.toLowerCase().replace(/\s+/g, " ");
learning.post(
  "/questions",
  bankAccess("create"),
  validate(z.strictObject({ course: id, items: z.array(bankFields).min(1).max(30) })),
  async (req, res) => {
    ok(
      res,
      await mutate(async () => {
        const { course, items } = req.body;
        await target("courses", course, req.user);
        const keys = items.map((i) => normalize(i.prompt));
        if (
          new Set(keys).size !== keys.length ||
          (await BankItem.exists({ course, key: { $in: keys } }))
        )
          fail(409, "Duplicate question. Review the prompts before importing.");
        const saved = await BankItem.insertMany(
          items.map((i, n) => ({ ...i, key: keys[n], author: req.user._id, course })),
        );
        return { id: saved[0].id, saved: saved.length };
      }),
      201,
    );
  },
);
for (const action of ["review", "revise"]) {
  learning.post(
    "/questions/:id/" + action,
    bankAccess(action === "review" ? "review" : "create"),
    validate(
      z.strictObject({
        version: z.number().int().nonnegative(),
        ...(action === "review" ? { approve: z.boolean(), note: text(300) } : { item: bankFields }),
      }),
    ),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid question.");
      ok(
        res,
        await mutate(async () => {
          const row = await BankItem.findById(req.params.id).select("+history +solution");
          if (!row) fail(404, "Question unavailable.");
          await target("courses", row.course, req.user);
          if (row.__v !== req.body.version) fail(409, "Question changed. Reload first.");
          const prior = row.toObject();
          delete prior.history;
          if (row.history.length >= 30) fail(409, "Revision limit reached.");
          row.history.push(prior);
          if (action === "review") {
            if (row.stage !== "Draft" || row.author.equals(req.user._id))
              fail(409, "Independent review of a draft required.");
            row.set({
              stage: req.body.approve ? "Approved" : "Returned",
              reviewer: req.user._id,
              note: req.body.note,
            });
          } else {
            if (!row.author.equals(req.user._id)) fail(403, "Only the author may revise.");
            const item = req.body.item;
            if (row.kind !== item.kind) fail(409, "Question visibility cannot change.");
            row.set({
              ...item,
              diagram: item.diagram,
              key: normalize(item.prompt),
              stage: "Draft",
              note: undefined,
              reviewer: undefined,
            });
          }
          await row.save();
          return { id: row.id };
        }),
      );
    },
  );
}
