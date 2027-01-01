import { current, isRegisterPost, requireStorage } from "../config/tenant.js";
import { RuleVersion, defaults } from "../config/rules.js";
import { SectionMove } from "../models/SectionMove.js";
import { Release } from "../models/Support.js";
import { Exam, Supplement } from "../models/Teaching.js";
import { today } from "./operations.js";
import { together } from "../utils/coalesce.js";
import { activateTransfers } from "./transfers.js";

// Detect the common case of no scheduled changes with one pool checkout.
// Each queue contributes at most one marker. Never cache a completed decision.
const check = together(async () => {
  const date = today();
  const scheduled = { status: "Scheduled", effective: { $lte: date } };
  const approved = { phase: "Approved", publishAt: { $lte: new Date() } };
  const rows = await RuleVersion.aggregate([
    { $sort: { _id: -1 } },
    { $limit: 1 },
    { $project: { _id: 0, rules: 1 } },
    ...[
      [SectionMove, scheduled],
      [Release, scheduled],
      [Exam, approved],
      [Supplement, approved],
    ].map(([model, where]) => ({
      $unionWith: {
        coll: model.collection.name,
        pipeline: [
          { $match: where },
          { $limit: 1 },
          { $project: { _id: 0, pending: { $literal: true } } },
        ],
      },
    })),
  ]);
  if (rows.some((r) => r.pending) || today() !== date) return null;
  return rows[0]?.rules ?? defaults;
});
export async function academicReadiness(req, res, next) {
  if (
    (req.method === "GET" && ["/marks/mine", "/dashboard", "/fees"].includes(req.path)) ||
    isRegisterPost(req)
  ) {
    const tenant = current()?.tenant;
    const [rules] = await Promise.all([
      check(),
      tenant && isRegisterPost(req) ? requireStorage(tenant) : null,
    ]);
    if (rules) {
      res.locals.checkedRules = rules;
      return next();
    }
  }
  // Preserve the ordinary transfer, release, and publication order whenever
  // anything is due, including the transactional rechecks and audit writes.
  return activateTransfers(req, res, next);
}
