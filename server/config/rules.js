import { together } from "../utils/coalesce.js";
import { tenantModel } from "../config/tenant.js";
import mongoose from "mongoose";

import { policy, context } from "./grading.js";
import { fail } from "../utils/http.js";
import { Mark } from "../models/Teaching.js";
export const RuleVersion = tenantModel(
  "AcademicRuleVersion",
  new mongoose.Schema(
    {
      _id: Number,
      rules: { type: mongoose.Schema.Types.Mixed, required: true },
      author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    },
    { timestamps: true },
  ),
);
export const defaults = {
  version: 0,
  internal: 30,
  external: 70,
  bands: policy.bands,
  attendanceMinimum: 75,
  creditMode: "weighted",
  maxBacklogs: null,
  requireResults: false,
  semesters: 8,
  examTypes: ["Midterm", "Final"],
  workingDays: [1, 2, 3, 4, 5, 6, 7],
  holidays: [],
  teachingDates: [],
  requirePlanReview: false,
  duration: 60,
};

export const active = () => context.getStore() || defaults;
export const latest = async () =>
  (await RuleVersion.findOne().sort({ _id: -1 }).lean())?.rules || defaults;
const concurrentRules = together(latest);
export const academicContext = (publishDue) => async (req, res, next) => {
  if (
    !/^\/(dashboard|performance|insights|attendance|marks|timetable|family|support|documents|lectures|desk|administration|exams|institution)(\/|$)/.test(
      req.path,
    )
  )
    return next();
  if (res.locals.checkedRules) return context.run(res.locals.checkedRules, next);
  // Scheduled exam releases use their stored scales. Wait for both
  // operations before exposing results or entering the grading context.
  const [rules] = await Promise.all([concurrentRules(), publishDue(req)]);
  context.run(rules, next);
};
export function working(date) {
  const r = active();
  return (
    !r.holidays.includes(date) &&
    (r.teachingDates?.includes(date) || r.workingDays.includes(new Date(date).getUTCDay() || 7))
  );
}
export async function scaleFor(course) {
  const first = await Mark.findOne({ course }).select("scale").sort({ createdAt: 1 }).lean();
  const r = first ? first.scale || defaults : await latest();
  return {
    version: r.version,
    internal: r.internal,
    external: r.external,
    bands: r.bands,
    creditMode: r.creditMode,
    pass: r.bands.at(-2)[0],
  };
}
export function checkScore(scale, row) {
  if (row.internal > scale.internal || row.external > scale.external)
    fail(
      400,
      "Use the course limits of " +
        scale.internal +
        " internal and " +
        scale.external +
        " external marks.",
    );
}
