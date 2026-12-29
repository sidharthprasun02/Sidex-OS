import { Admission } from "../models/Registry.js";
import { Intake } from "../models/Duty.js";
import { User } from "../models/User.js";
import { FeePlan } from "../models/Operations.js";
import { checkSeats, mutate } from "./registrar.js";
import { fail } from "../utils/http.js";

export function visibleOffer(row) {
  const o = row.offer;
  if (!o) return undefined;
  return {
    reference: String(o._id),
    state:
      o.state === "Enrolled" || o.state === "Released"
        ? o.state
        : o.expires <= new Date()
          ? "Expired"
          : o.state,
    issued: o.issued,
    expires: o.expires,
    section: o.section,
    batch: o.batch,
    terms: o.terms,
  };
}

export async function reviewOptions(id) {
  const row = await Admission.findById(id).lean();
  if (!row) fail(404, "Application unavailable.");
  const plans = await FeePlan.distinct("_id", { program: row.program, semester: 1 });
  const intakes = await Intake.find({
    plan: { $in: plans },
    ...(row.walkIn?.intake ? { _id: row.walkIn.intake } : {}),
  })
    .populate("plan", "batch title")
    .sort({ section: 1 })
    .limit(200)
    .lean();
  // Compare name tokens irrespective of order and punctuation. A match never merges records.
  const tokens = [...new Set(row.name.normalize("NFKC").match(/[\p{L}\p{N}]+/gu) || [])].slice(
    0,
    5,
  );
  const conditions = [{ email: row.email }];
  if (tokens.length)
    conditions.push({
      $and: tokens.map((token) => ({
        name: { $regex: "(?:^|[^\\p{L}\\p{N}])" + token + "(?:$|[^\\p{L}\\p{N}])", $options: "i" },
      })),
    });
  const candidates = await Admission.find({ _id: { $ne: row._id }, $or: conditions })
    .select("name email status subject")
    .limit(10)
    .lean();
  const accounts = await User.find({ role: "student", $or: conditions })
    .select("name email")
    .limit(10)
    .lean();
  return { intakes, candidates, accounts };
}

export async function issueOffer(actor, id, { version, intake, through, terms, review }) {
  return mutate(async () => {
    const row = await Admission.findOne({
      _id: id,
      status: "Offered",
      __v: version,
      "conversion.student": null,
    }).select("+offerHistory");
    if (!row || row.walkIn?.operator?.equals(actor._id))
      fail(409, "Application unavailable. Refresh the list.");
    if (row.offer && row.offer.state !== "Released" && row.offer.expires > new Date())
      fail(409, "An active offer already exists.");
    if (
      (await User.exists({ email: row.email })) ||
      (await Admission.exists({
        _id: { $ne: row._id },
        email: row.email,
        "offer.state": { $in: ["Reserved", "Accepted"] },
        "offer.expires": { $gt: new Date() },
      }))
    )
      fail(409, "Resolve the existing account or reservation before issuing an offer.");
    const entry = await Intake.findById(intake);
    const plan =
      entry && (await FeePlan.findOne({ _id: entry.plan, program: row.program, semester: 1 }));
    if (!plan || (row.walkIn?.intake && !row.walkIn.intake.equals(intake)))
      fail(409, "Choose the reviewed intake for this programme.");
    const expires = new Date(through + "T23:59:59.999+05:30");
    if (!(expires > new Date())) fail(400, "Choose an unexpired date in IST.");
    await checkSeats({
      program: row.program,
      semester: 1,
      section: entry.section,
      batch: plan.batch,
    });
    if (row.offer) {
      row.offerHistory ??= [];
      row.offerHistory.push(row.offer.toObject());
    }
    row.offer = {
      intake,
      section: entry.section,
      batch: plan.batch,
      issuer: actor._id,
      issued: new Date(),
      expires,
      terms,
      review,
    };
    row.increment();
    await row.save();
    return { id: row.id };
  });
}
