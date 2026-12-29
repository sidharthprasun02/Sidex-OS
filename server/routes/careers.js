import { issuePass, usePass, passCode } from "../services/passes.js";
import { Router } from "express";
import { z } from "zod";
import { Application, types, stages, Resume } from "../models/Careers.js";
import { id } from "../config/academicValidation.js";
import { checkPermission } from "../middleware/auth.js";
import { fail, validate, ok } from "../utils/http.js";
import { mutate } from "../services/registrar.js";
import { change, directory } from "../services/careers.js";

export const careers = Router();
const common = {
  q: z.string().trim().max(80).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(20),
  order: z.enum(["asc", "desc"]).default("desc"),
};
const kind = z.enum(types);
const query = z.discriminatedUnion("view", [
  z.strictObject({
    ...common,
    view: z.literal("companies"),
    filter: z.literal("Archived").optional(),
    sort: z.enum(["name", "sector", "createdAt"]).default("createdAt"),
  }),
  z.strictObject({
    ...common,
    view: z.literal("openings"),
    kind: kind.optional(),
    filter: z.enum(["Open", "Closed"]).optional(),
    sort: z.enum(["deadline", "createdAt", "title", "semester"]).default("createdAt"),
  }),
  z.strictObject({
    ...common,
    view: z.literal("applications"),
    kind: kind.optional(),
    filter: z.enum(stages).optional(),
    sort: z.enum(["createdAt", "updatedAt", "status", "rollNumber"]).default("updatedAt"),
  }),
]);
careers.get("/careers", checkPermission("careers", "read"), async (req, res) => {
  const result = query.safeParse(req.query);
  if (!result.success) fail(400, "Invalid careers search.");
  ok(res, await directory(req.user, result.data));
});
const text = (n) => z.string().trim().min(1).max(n);
const version = z.number().int().nonnegative();
const company = { name: text(100), sector: text(80), email: z.email().max(254).toLowerCase() };
const deadline = z.iso.date();
const note = text(600);
const link = z
  .url({ protocol: /^https$/ })
  .max(500)
  .refine((s) => {
    const u = new URL(s);
    return !u.username && !u.password;
  });
careers.post(
  "/careers/resume",
  checkPermission("careers", "apply"),
  validate(z.strictObject({ url: link.nullable() })),
  async (req, res) => {
    const student = req.user._id;
    ok(
      res,
      await mutate(async () => {
        if (req.body.url)
          await Resume.findOneAndUpdate(
            { student },
            { $set: { url: req.body.url } },
            { upsert: true, runValidators: true },
          );
        else await Resume.deleteOne({ student });
        return { id: String(student) };
      }),
    );
  },
);
careers.post(
  "/careers/:id/pass",
  checkPermission("careers", "apply"),
  validate(z.strictObject({})),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid application.");
    ok(
      res,
      await mutate(async () => {
        const row = await Application.findOne({
          _id: req.params.id,
          student: req.user._id,
          status: "Interview",
        });
        const meeting = row?.history.at(-1);
        if (
          !meeting ||
          meeting.attendance ||
          meeting.date !== new Date(Date.now() + 19800000).toISOString().slice(0, 10)
        )
          fail(409, "No pending interview today.");
        return issuePass(req.user, row, "Interview");
      }),
    );
  },
);
careers.post(
  "/careers/:id/attendance",
  checkPermission("careers", "review"),
  validate(
    z.strictObject({
      version,
      code: passCode.optional(),
      attendance: z.enum(["Present", "Absent"]),
    }),
  ),
  async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid application.");
    ok(
      res,
      await mutate(async () => {
        const row = await Application.findOne({
          _id: req.params.id,
          __v: req.body.version,
          status: "Interview",
        });
        const meeting = row?.history.at(-1);
        if (
          !meeting ||
          meeting.attendance ||
          !(Date.parse(meeting.date + "T" + meeting.start + ":00+05:30") <= Date.now())
        )
          fail(409, "Interview has not started, changed or was already recorded.");
        if (req.body.attendance === "Present") await usePass(row, "Interview", req.body.code);
        meeting.attendance = req.body.attendance;
        meeting.recordedAt = new Date();
        meeting.recordedBy = req.user._id;
        row.increment();
        await row.save();
        return { id: row.id };
      }),
    );
  },
);
const actions = {
  register: ["manage", company],
  edit: ["manage", { version, ...company }],
  archive: ["manage", { version }],
  post: [
    "manage",
    {
      version,
      kind,
      title: text(120),
      description: text(2000),
      location: text(100),
      compensation: text(100),
      semester: z.number().int().min(1).max(16),
      deadline,
    },
  ],
  close: ["manage", { version }],
  extend: ["manage", { version, deadline }],
  apply: [
    "apply",
    {
      version,
      statement: text(1500),
      portfolio: link.optional(),
      resume: link.optional(),
    },
  ],
  review: [
    "review",
    {
      version,
      status: z.enum(["Shortlisted", "Interview", "Offered", "Rejected", "Joined", "Completed"]),
      date: z.iso.date().optional(),
      start: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .optional(),
      letter: link.optional(),
      note,
    },
  ],
  respond: ["respond", { version, status: z.enum(["Accepted", "Declined", "Withdrawn"]), note }],
};
for (const [action, [permission, fields]] of Object.entries(actions)) {
  careers.post(
    action === "register" ? "/careers" : "/careers/:id/" + action,
    checkPermission("careers", permission),
    validate(z.strictObject(fields)),
    async (req, res) => {
      if (action !== "register" && !id.safeParse(req.params.id).success)
        fail(400, "Invalid record ID.");
      if (req.body.date && !["Joined", "Completed", "Interview"].includes(req.body.status))
        fail(400, "Unexpected date.");
      if (req.body.letter && req.body.status !== "Offered")
        fail(400, "Attach a letter only when offering a position.");
      if (req.body.start && req.body.status !== "Interview") fail(400, "Unexpected time.");
      const data = await mutate(async () => ({
        id: (await change(req.user, req.params.id, action, req.body)).id,
      }));
      ok(res, data, ["register", "post", "apply"].includes(action) ? 201 : 200);
    },
  );
}
