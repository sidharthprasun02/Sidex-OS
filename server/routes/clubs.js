import { Router } from "express";
import { z } from "zod";
import { Club, Membership, Achievement } from "../models/Institution.js";
import { User } from "../models/User.js";
import { Enrollment } from "../models/Academic.js";
import { checkPermission } from "../middleware/auth.js";
import { id } from "../config/academicValidation.js";
import { attachment } from "./learning.js";
import { today } from "../services/operations.js";
import { mutate } from "../services/registrar.js";
import { ok, fail, validate } from "../utils/http.js";
export const clubs = Router();
const path = "/clubs";
const permit = (action) => checkPermission("institution", action);
const year = z.number().int().min(2000).max(2200);
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{1,20}$/);
clubs.get(path, permit("clubs"), async (req, res) => {
  const result = z
    .strictObject({
      year: z.coerce.number().int().min(2000).max(2200),
      view: z.enum(["Directory", "Achievements", "Members"]),
      page: z.coerce.number().int().min(1).max(10000).default(1),
      size: z.coerce.number().int().min(1).max(50).default(10),
      q: z.string().trim().max(20).default(""),
      filter: z
        .enum(["Open", "Closed", "Submitted", "Verified", "Returned", "Joined", "Withdrawn"])
        .optional(),
      order: z.enum(["asc", "desc"]).default("desc"),
      sort: z.literal("createdAt").default("createdAt"),
    })
    .safeParse(req.query);
  if (!result.success) fail(400, "Check the club filters.");
  const { year, view, page, size, q, filter, order } = result.data;
  const student = req.user.role === "student",
    directory = view === "Directory",
    members = view === "Members";
  const condition = { year };
  if (!student && !directory) {
    if (
      req.user.role !== "faculty" &&
      !(members && ["admin", "super_admin"].includes(req.user.role))
    )
      fail(403, "Restricted to assigned faculty.");
    if (req.user.role === "faculty") condition.owner = req.user._id;
  }
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    condition.$or = [{ code: pattern }, { name: pattern }];
  }
  const where = directory
    ? condition
    : {
        club: { $in: await Club.distinct("_id", condition) },
        ...(student ? { student: req.user._id } : {}),
      };
  if (filter) where.status = filter;
  const Model = directory ? Club : members ? Membership : Achievement;
  const cursor = Model.find(where)
    .sort({ createdAt: order === "asc" ? 1 : -1, _id: 1 })
    .skip((page - 1) * size)
    .limit(size);
  if (directory) cursor.populate("owner", "name");
  else {
    cursor.populate("club", "code name");
    if (!student) cursor.populate("student", "name");
    if (members && !student) cursor.select("-choices");
    if (members && student) cursor.populate("choices", "code");
  }
  const items = await cursor.lean();
  if (directory) {
    const stats = await Membership.aggregate([
      { $match: { club: { $in: items.map((c) => c._id) }, status: "Joined" } },
      { $group: { _id: "$club", used: { $sum: 1 } } },
    ]);
    for (const c of items)
      c.remaining = c.capacity - (stats.find((r) => r._id.equals(c._id))?.used || 0);
  }
  const mine = student
    ? await Membership.findOne({ student: req.user._id, year, status: "Joined" })
        .populate("club", "name code")
        .lean()
    : null;
  ok(res, { items, total: await Model.countDocuments(where), mine, page, size });
});
const post = (action, permission, fields, handler) =>
  clubs.post(
    path + "/" + action,
    permit(permission),
    validate(z.strictObject(fields)),
    async (req, res) =>
      ok(res, await mutate(async () => ({ id: (await handler(req.user, req.body)).id }))),
  );
post(
  "create",
  "organize",
  {
    year,
    code,
    name: z.string().trim().min(2).max(100),
    capacity: z.number().int().min(1).max(5000),
    until: z.iso.date(),
    faculty: z.email().toLowerCase(),
  },
  async (user, { faculty, ...data }) => {
    const owner = await User.findOne({ email: faculty, active: true, role: "faculty" });
    if (!owner || data.until < today() || Number(data.until.slice(0, 4)) !== data.year)
      fail(400, "Check the active faculty email and deadline within the selected year.");
    return Club.create({ ...data, owner: owner._id });
  },
);
post(
  "join",
  "joinClub",
  { year, choices: z.array(code).min(1).max(3) },
  async (user, { year, choices }) => {
    const student = user._id;
    if (!(await Enrollment.exists({ student }))) fail(409, "Enrollment required.");
    if (new Set(choices).size !== choices.length) fail(400, "Rank distinct clubs.");
    if (await Membership.exists({ year, student, status: "Joined" }))
      fail(409, "Already assigned for this year.");
    const rows = await Club.find({
      year,
      code: { $in: choices },
      status: "Open",
      until: { $gte: today() },
    });
    if (rows.length !== choices.length) fail(400, "Use active club codes from the selected year.");
    const ranked = choices.map((c) => rows.find((r) => r.code === c));
    for (const c of ranked)
      if ((await Membership.countDocuments({ club: c._id, status: "Joined" })) < c.capacity)
        return Membership.create({ year, student, club: c._id, choices: ranked.map((r) => r._id) });
    fail(409, "All choices are full.");
  },
);
post("withdraw", "joinClub", { membership: id }, async (user, { membership }) => {
  const row = await Membership.findOneAndUpdate(
    { _id: membership, student: user._id, status: "Joined" },
    { $set: { status: "Withdrawn" } },
    { returnDocument: "after" },
  );
  if (!row) fail(409, "Membership unavailable.");
  return row;
});
post(
  "submit",
  "joinClub",
  { membership: id, title: z.string().trim().min(3).max(120), url: attachment.unwrap().max(500) },
  async (user, { membership, title, url }) => {
    const m = await Membership.findOne({ _id: membership, student: user._id, status: "Joined" });
    if (!m) fail(409, "Active membership required.");
    if (
      await Achievement.exists({
        student: user._id,
        club: m.club,
        title,
        status: { $ne: "Returned" },
      })
    )
      fail(409, "Already submitted.");
    return Achievement.create({ student: user._id, club: m.club, title, url });
  },
);
post(
  "review",
  "verifyAchievement",
  {
    achievement: id,
    decision: z.string().trim().min(4).max(300),
    status: z.enum(["Verified", "Returned"]),
  },
  async (user, { achievement, status, decision }) => {
    const row = await Achievement.findOne({ _id: achievement, status: "Submitted" });
    if (!row || !(await Club.exists({ _id: row.club, owner: user._id })))
      fail(404, "Submission unavailable.");
    row.status = status;
    row.reviewer = user._id;
    row.decision = decision;
    return row.save();
  },
);
