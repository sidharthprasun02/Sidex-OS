import { Admission } from "./Registry.js";
import mongoose from "mongoose";
import { tenantModel } from "../config/tenant.js";
const ref = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref, required: true });
const schema = new mongoose.Schema(
  {
    enrollment: ref("Enrollment"),
    student: ref("User"),
    author: ref("User"),
    department: ref("Department"),
    program: ref("Program"),
    batch: Number,
    semester: Number,
    from: String,
    section: String,
    effective: { type: String, required: true },
    reason: { type: String, required: true, maxlength: 300 },
    mapping: String,
    programCode: String,
    digest: String,
    invoiceCount: Number,
    status: {
      type: String,
      enum: ["Scheduled", "Applied", "Blocked", "Cancelled", "Review", "Rejected"],
      default: "Scheduled",
    },
    decision: String,
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, strict: "throw" },
);
schema.index({ student: 1, updatedAt: -1 });
schema.index({ department: 1, updatedAt: -1 });
schema.index({ enrollment: 1 }, { unique: true, partialFilterExpression: { status: "Scheduled" } });
schema.index({ status: 1, effective: 1 });
schema.index({ program: 1, batch: 1, semester: 1, section: 1, status: 1 });
export const SectionMove = tenantModel("SectionMove", schema, "erp_section_moves");
export const reserved = async (cohort, exclude, offer) =>
  (await SectionMove.countDocuments({
    ...cohort,
    status: "Scheduled",
    ...(exclude ? { _id: { $ne: exclude } } : {}),
  })) +
  (Number(cohort.semester) === 1
    ? await Admission.countDocuments({
        program: cohort.program,
        "offer.batch": cohort.batch,
        "offer.section": cohort.section,
        "offer.state": { $in: ["Reserved", "Accepted"] },
        "offer.expires": { $gt: new Date() },
        ...(offer ? { _id: { $ne: offer } } : {}),
      })
    : 0);
